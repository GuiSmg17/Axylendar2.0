import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { Mood } from '../../../shared/messages';
import { ANTIC_MS, gazeFromOffset, seasonOf } from '../../../shared/personality';
import type { Antic, Season } from '../../../shared/personality';
import { getCursor, startCursorBus } from '../../cursorBus';

/**
 * Axy em 3D (three.js). O modelo é construído em código (esferas, cápsulas e cilindros
 * com materiais "plasticina"), sem ficheiros externos. Os olhos e a cabeça seguem o rato,
 * o corpo vira-se, e há travessuras (`action`) como dançar, espirrar ou tropeçar.
 */
export interface AxyAction {
  name: Antic;
  /** Muda para repetir a mesma travessura. */
  key: number;
}

export interface Mascot3DProps {
  mood: Mood;
  size: number;
  variant: 'full' | 'portrait';
  pose: 'stand' | 'lie' | 'bed';
  facing: 'left' | 'right';
  action?: AxyAction | null;
  /** Segue o rato com os olhos e a cabeça (desligado por omissão). */
  followCursor?: boolean;
  /** 0 = calmo, 1 = despacha-se, 2 = pânico, 3 = cronómetro às costas. */
  urgency?: 0 | 1 | 2 | 3;
  /** O rato está por cima dele: encolhe-se e fica atento. */
  hover?: boolean;
  /** Chapéu de festa. */
  party?: boolean;
  /** Acessório da estação (por omissão, a estação actual). */
  season?: Season;
  className?: string;
  onFail?: () => void;
}

type EyeKind = 'open' | 'wide' | 'happy' | 'closed' | 'up';
type MouthKind = 'smile' | 'grin' | 'o' | 'flat' | 'tiny';
type ArmKind = 'rest' | 'wave' | 'up' | 'swing';

interface Look {
  eyes: EyeKind;
  mouth: MouthKind;
  arms: ArmKind;
  fx: 'none' | 'zzz' | 'sparkles' | 'sweat' | 'think';
  droop?: boolean;
}

const LOOKS: Record<Mood, Look> = {
  idle: { eyes: 'open', mouth: 'smile', arms: 'rest', fx: 'none' },
  happy: { eyes: 'open', mouth: 'smile', arms: 'rest', fx: 'none' },
  excited: { eyes: 'wide', mouth: 'grin', arms: 'up', fx: 'none' },
  celebrating: { eyes: 'happy', mouth: 'grin', arms: 'up', fx: 'sparkles' },
  thinking: { eyes: 'up', mouth: 'flat', arms: 'rest', fx: 'think' },
  surprised: { eyes: 'wide', mouth: 'o', arms: 'rest', fx: 'none' },
  worried: { eyes: 'open', mouth: 'tiny', arms: 'rest', fx: 'sweat', droop: true },
  sleepy: { eyes: 'closed', mouth: 'tiny', arms: 'rest', fx: 'none', droop: true },
  sleeping: { eyes: 'closed', mouth: 'tiny', arms: 'rest', fx: 'zzz', droop: true },
  waving: { eyes: 'open', mouth: 'grin', arms: 'wave', fx: 'none' },
  walking: { eyes: 'open', mouth: 'smile', arms: 'swing', fx: 'none' },
};

const C = {
  body: 0xf8b7c8,
  belly: 0xffe1e8,
  gill: 0xff8fa6,
  gillTip: 0xffb3c4,
  limb: 0xf4a9bd,
  ink: 0x2a2233,
  mouth: 0x8e3350,
  cheek: 0xff7d9c,
  star: 0xf6b93b,
};

const damp = (cur: number, target: number, k: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-k * dt));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (p: number) => p * p * (3 - 2 * p);
const smoothstep = (a: number, b: number, v: number) => ease(clamp((v - a) / (b - a), 0, 1));

function makeText(char: string, color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    g.font = '800 46px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 6;
    g.strokeStyle = '#ffffff';
    g.strokeText(char, 32, 34);
    g.fillStyle = color;
    g.fillText(char, 32, 34);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(60,40,90,0.34)');
    gr.addColorStop(1, 'rgba(60,40,90,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(c);
}

interface Rig {
  root: THREE.Group;
  lie: THREE.Group;
  body: THREE.Group;
  bodyMesh: THREE.Mesh;
  head: THREE.Group;
  eyes: THREE.Group[];
  eyeBase: THREE.Vector3[];
  smile: THREE.Mesh;
  openMouth: THREE.Mesh;
  cheeks: THREE.Mesh[];
  gills: THREE.Group[]; // [esq 0..2, dir 0..2]
  arms: THREE.Group[]; // [esq, dir]
  legs: THREE.Group[];
  tail: THREE.Group[];
  shadow: THREE.Mesh;
  fxZ: THREE.Sprite[];
  fxStars: THREE.Mesh[];
  fxThink: THREE.Mesh[];
  fxSweat: THREE.Mesh;
  fx: THREE.Group;
  bed: THREE.Group;
  blanket: THREE.Mesh;
  sun: THREE.Group;
  scarf: THREE.Group;
  beanie: THREE.Group;
  boots: THREE.Group[];
  hat: THREE.Group;
  watch: THREE.Group;
  watchHand: THREE.Mesh;
  dizzyStars: THREE.Mesh[];
  dispose: () => void;
}

function buildAxy(): Rig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(o: T): T => {
    disposables.push(o);
    return o;
  };
  const mat = (color: number, rough = 0.62) => track(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 }));
  const sphereGeo = track(new THREE.SphereGeometry(1, 32, 24));
  const smallSphere = track(new THREE.SphereGeometry(1, 16, 12));
  const capsuleGeo = track(new THREE.CapsuleGeometry(1, 1, 6, 14));

  const mBody = mat(C.body);
  const mBelly = mat(C.belly, 0.7);
  const mGill = mat(C.gill, 0.55);
  const mGillTip = mat(C.gillTip, 0.5);
  const mLimb = mat(C.limb);
  const mInk = track(new THREE.MeshStandardMaterial({ color: C.ink, roughness: 0.25, metalness: 0 }));
  const mWhite = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const mMouth = mat(C.mouth, 0.5);
  const mCheek = track(new THREE.MeshBasicMaterial({ color: C.cheek, transparent: true, opacity: 0.34, depthWrite: false }));

  const blob = (geo: THREE.BufferGeometry, m: THREE.Material, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.scale.set(sx, sy, sz);
    mesh.position.set(x, y, z);
    return mesh;
  };

  const root = new THREE.Group();
  const lie = new THREE.Group();
  lie.rotation.order = 'YXZ';
  root.add(lie);
  const body = new THREE.Group();
  lie.add(body);

  // ---- corpo
  const bodyMesh = blob(sphereGeo, mBody, 0.52, 0.6, 0.46, 0, 0.02, 0);
  body.add(bodyMesh);
  body.add(blob(sphereGeo, mBelly, 0.36, 0.45, 0.3, 0, -0.02, 0.2));

  // ---- cabeça (pivô no pescoço)
  const head = new THREE.Group();
  head.position.set(0, 0.62, 0.04);
  body.add(head);
  head.add(blob(sphereGeo, mBody, 0.8, 0.64, 0.68, 0, 0.2, 0));
  // brilho suave no topo
  head.add(blob(smallSphere, track(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false })), 0.2, 0.07, 0.12, -0.25, 0.7, 0.34));

  // olhos
  const eyes: THREE.Group[] = [];
  const eyeBase: THREE.Vector3[] = [];
  for (const s of [-1, 1]) {
    const g = new THREE.Group();
    const p = new THREE.Vector3(s * 0.28, 0.27, 0.6);
    g.position.copy(p);
    eyeBase.push(p.clone());
    g.rotation.y = s * 0.35;
    g.add(blob(sphereGeo, mInk, 0.105, 0.115, 0.07));
    g.add(blob(smallSphere, mWhite, 0.036, 0.036, 0.03, -0.033, 0.04, 0.06));
    g.add(blob(smallSphere, track(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 })), 0.017, 0.017, 0.02, 0.035, -0.04, 0.06));
    head.add(g);
    eyes.push(g);
  }

  // bochechas
  const cheeks: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const m = blob(smallSphere, mCheek, 0.11, 0.075, 0.03, s * 0.44, 0.12, 0.52);
    m.rotation.y = s * 0.6;
    head.add(m);
    cheeks.push(m);
  }

  // boca: arco de sorriso + boca aberta
  const smileGeo = track(new THREE.TorusGeometry(0.07, 0.014, 8, 20, Math.PI));
  const smile = new THREE.Mesh(smileGeo, mMouth);
  smile.rotation.z = Math.PI; // arco para baixo = sorriso
  smile.position.set(0, 0.16, 0.655);
  head.add(smile);
  const openMouth = blob(smallSphere, mMouth, 0.06, 0.05, 0.02, 0, 0.1, 0.655);
  openMouth.visible = false;
  head.add(openMouth);

  // guelras: 3 de cada lado, em leque
  const gills: THREE.Group[] = [];
  const gillGeo = track(new THREE.CylinderGeometry(0.018, 0.05, 1, 10));
  gillGeo.translate(0, 0.5, 0);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      g.position.set(s * 0.66, 0.4 - i * 0.17, -0.02);
      const len = 0.42 - i * 0.04;
      const stalk = new THREE.Mesh(gillGeo, mGill);
      stalk.scale.set(1, len, 1);
      g.add(stalk);
      const tip = blob(smallSphere, mGillTip, 0.06, 0.06, 0.05, 0, len, 0);
      g.add(tip);
      g.userData = { side: s, i, rest: 0.55 + i * 0.42 };
      head.add(g);
      gills.push(g);
    }
  }

  // ---- braços
  const arms: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(s * 0.46, 0.2, 0.1);
    const m = blob(capsuleGeo, mLimb, 0.085, 0.1, 0.085, 0, -0.16, 0);
    g.add(m);
    body.add(g);
    arms.push(g);
  }

  // ---- pernas
  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(s * 0.22, -0.42, 0.1);
    g.add(blob(capsuleGeo, mLimb, 0.1, 0.1, 0.1, 0, -0.1, 0));
    g.add(blob(sphereGeo, mLimb, 0.14, 0.07, 0.19, 0, -0.27, 0.06));
    body.add(g);
    legs.push(g);
  }

  // ---- cauda em cadeia (para trás, -z)
  const tail: THREE.Group[] = [];
  let parent: THREE.Object3D = body;
  const tailMat = mBody;
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Group();
    if (i === 0) seg.position.set(0, -0.3, -0.34);
    else seg.position.set(0, 0, -0.2 + i * 0.015);
    const r = 0.2 - i * 0.026;
    const m = blob(sphereGeo, tailMat, r * 0.8, r * (i >= 3 ? 1.25 : 1), r * 1.25, 0, 0, -0.08);
    seg.add(m);
    parent.add(seg);
    tail.push(seg);
    parent = seg;
  }

  // ---- sombra
  const shadowTex = track(makeShadowTexture());
  const shadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.7, 1.2)),
    track(new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, -0.86, -0.05);
  root.add(shadow);

  // ---- efeitos
  const fx = new THREE.Group();
  root.add(fx);
  const zTex = track(makeText('Z', '#7C6CF0'));
  const fxZ: THREE.Sprite[] = [];
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: zTex, transparent: true, depthWrite: false })));
    sp.visible = false;
    fx.add(sp);
    fxZ.push(sp);
  }
  const mStar = track(new THREE.MeshStandardMaterial({ color: C.star, roughness: 0.3, emissive: C.star, emissiveIntensity: 0.35 }));
  const starGeo = track(new THREE.OctahedronGeometry(0.09));
  const fxStars: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(starGeo, mStar);
    m.visible = false;
    fx.add(m);
    fxStars.push(m);
  }
  const mBubble = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const fxThink: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const m = blob(smallSphere, mBubble, 0.04 + i * 0.025, 0.04 + i * 0.025, 0.04 + i * 0.025);
    m.visible = false;
    fx.add(m);
    fxThink.push(m);
  }
  const fxSweat = blob(smallSphere, track(new THREE.MeshBasicMaterial({ color: 0x8cd3f5 })), 0.05, 0.08, 0.05);
  fxSweat.visible = false;
  fx.add(fxSweat);

  // ---- acessórios das estações e extras
  const mDark = track(new THREE.MeshStandardMaterial({ color: 0x15121c, roughness: 0.15, metalness: 0.2 }));
  const cylGeo = track(new THREE.CylinderGeometry(1, 1, 1, 20));

  // óculos de sol (verão)
  const sun = new THREE.Group();
  for (const sx of [-1, 1]) {
    const lens = blob(sphereGeo, mDark, 0.15, 0.12, 0.035, sx * 0.29, 0.27, 0.69);
    lens.rotation.y = sx * 0.3;
    sun.add(lens);
    const arm = blob(cylGeo, mDark, 0.014, 0.5, 0.014, sx * 0.6, 0.3, 0.42);
    arm.rotation.x = Math.PI / 2;
    sun.add(arm);
  }
  const bridge = blob(cylGeo, mDark, 0.014, 0.1, 0.014, 0, 0.29, 0.71);
  bridge.rotation.z = Math.PI / 2;
  sun.add(bridge);
  sun.visible = false;
  head.add(sun);

  // cachecol (outono)
  const scarf = new THREE.Group();
  const mScarf = mat(0xe0533d, 0.85);
  const mScarf2 = mat(0xf6b93b, 0.85);
  const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.4, 0.095, 12, 32)), mScarf);
  ring.rotation.x = Math.PI / 2;
  ring.scale.set(1, 0.9, 1);
  ring.position.set(0, 0.36, 0.02);
  scarf.add(ring);
  const stripe = new THREE.Mesh(track(new THREE.TorusGeometry(0.4, 0.03, 8, 32)), mScarf2);
  stripe.rotation.x = Math.PI / 2;
  stripe.scale.set(1, 0.9, 1);
  stripe.position.set(0, 0.4, 0.02);
  scarf.add(stripe);
  const tailA = blob(capsuleGeo, mScarf, 0.085, 0.14, 0.04, 0.2, 0.15, 0.38);
  tailA.rotation.z = 0.12;
  scarf.add(tailA);
  scarf.visible = false;
  body.add(scarf);

  // gorro (inverno)
  const beanie = new THREE.Group();
  const mBeanie = mat(0x4ec3d6, 0.85);
  const capGeo = track(new THREE.SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2));
  beanie.add(blob(capGeo, mBeanie, 0.77, 0.55, 0.68, 0, 0.45, -0.03));
  const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.72, 0.07, 10, 32)), mat(0xffffff, 0.9));
  rim.rotation.x = Math.PI / 2;
  rim.scale.set(1.04, 0.94, 1);
  rim.position.set(0, 0.46, -0.03);
  beanie.add(rim);
  beanie.add(blob(sphereGeo, mat(0xffffff, 0.95), 0.12, 0.12, 0.12, 0, 1.03, -0.03));
  beanie.visible = false;
  head.add(beanie);

  // botas (primavera)
  const boots: THREE.Group[] = [];
  const mBoot = mat(0x59b36b, 0.5);
  const mSole = mat(0x3a2f2a, 0.7);
  for (const lg of legs) {
    const b = new THREE.Group();
    b.add(blob(cylGeo, mBoot, 0.13, 0.17, 0.13, 0, -0.15, 0.02));
    b.add(blob(sphereGeo, mBoot, 0.15, 0.1, 0.21, 0, -0.27, 0.06));
    b.add(blob(sphereGeo, mSole, 0.155, 0.035, 0.22, 0, -0.33, 0.06));
    b.visible = false;
    lg.add(b);
    boots.push(b);
  }

  // chapéu de festa
  const hat = new THREE.Group();
  const hatCone = new THREE.Mesh(track(new THREE.ConeGeometry(0.26, 0.6, 20)), mat(0x7c6cf0, 0.6));
  hatCone.position.set(0, 1.18, -0.02);
  hatCone.rotation.z = -0.18;
  hat.add(hatCone);
  hat.add(blob(sphereGeo, mat(0xf6b93b, 0.5), 0.07, 0.07, 0.07, 0.1, 1.5, -0.02));
  for (let i = 0; i < 3; i++) hat.add(blob(sphereGeo, mat(0xffffff, 0.6), 0.035, 0.035, 0.035, -0.07 + i * 0.07, 1.08 + i * 0.1, 0.2 - i * 0.02));
  hat.visible = false;
  head.add(hat);

  // cronómetro às costas
  const watch = new THREE.Group();
  const wRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.27, 0.045, 10, 28)), mat(0xd4d8e0, 0.3));
  watch.add(wRing);
  const wFace = new THREE.Mesh(track(new THREE.CircleGeometry(0.265, 28)), track(new THREE.MeshBasicMaterial({ color: 0xfffdf6 })));
  wFace.position.z = 0.004;
  watch.add(wFace);
  const wButton = blob(cylGeo, mat(0xd4d8e0, 0.3), 0.05, 0.07, 0.05, 0, 0.33, 0);
  watch.add(wButton);
  const watchHand = new THREE.Mesh(track(new THREE.BoxGeometry(0.025, 0.21, 0.01)), track(new THREE.MeshBasicMaterial({ color: 0xe0533d })));
  watchHand.geometry.translate(0, 0.095, 0);
  watchHand.position.z = 0.012;
  watch.add(watchHand);
  watch.position.set(0, 0.05, -0.5);
  watch.rotation.y = Math.PI;
  watch.visible = false;
  body.add(watch);

  // estrelinhas à volta da cabeça (tontura)
  const dizzyStars: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(starGeo, mStar);
    m.visible = false;
    root.add(m);
    dizzyStars.push(m);
  }

  // ---- caminha (tirada das costas, pousada no chão)
  const bed = new THREE.Group();
  bed.visible = false;
  const mMat = mat(0x9b8cf0, 0.8);
  const mPillow = mat(0xffffff, 0.85);
  const mBlanket = mat(0xffd27d, 0.8);
  bed.add(blob(sphereGeo, mMat, 1.3, 0.13, 0.66, 0.1, 0.12, 0));
  bed.add(blob(sphereGeo, mPillow, 0.34, 0.1, 0.3, 0.88, 0.27, 0));
  const blanket = blob(sphereGeo, mBlanket, 0.7, 0.1, 0.6, -0.3, 0.58, 0);
  blanket.visible = false;
  bed.add(blanket);

  return {
    root,
    lie,
    body,
    bodyMesh,
    head,
    eyes,
    eyeBase,
    smile,
    openMouth,
    cheeks,
    gills,
    arms,
    legs,
    tail,
    shadow,
    fxZ,
    fxStars,
    fxThink,
    fxSweat,
    fx,
    bed,
    blanket,
    sun,
    scarf,
    beanie,
    boots,
    hat,
    watch,
    watchHand,
    dizzyStars,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/** Estado interno da animação (persiste entre fotogramas). */
interface AnimState {
  t: number;
  walk: number;
  lie: number;
  yaw: number;
  gx: number;
  gy: number;
  eyeY: number;
  eyeX: number;
  mouthOpen: number;
  smileX: number;
  smileY: number;
  armL: number;
  armR: number;
  armSwing: number;
  nextBlink: number;
  blink: number;
  actKey: number | null;
  act: Antic | null;
  actT0: number;
  startleAt: number;
  startle: number;
  bedP: number;
  hov: number;
  season: Season;
  seasonAt: number;
}

export function Mascot3D(props: Mascot3DProps) {
  const { size, variant, className } = props;
  const mount = useRef<HTMLDivElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    const host = mount.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    } catch {
      propsRef.current.onFail?.();
      return;
    }
    startCursorBus();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(size, size, false);
    renderer.setClearColor(0x000000, 0);
    const canvas = renderer.domElement;
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
    canvas.style.display = 'block';
    host.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
    const portrait = variant === 'portrait';
    if (portrait) {
      camera.position.set(0, 1.0, 3.5);
      camera.lookAt(0, 0.92, 0);
    } else {
      camera.position.set(0, 0.5, 5.7);
      camera.lookAt(0, 0.32, 0);
    }
    scene.add(new THREE.HemisphereLight(0xfff6fa, 0xcdbdf0, 1.35));
    const key = new THREE.DirectionalLight(0xffffff, 2.1);
    key.position.set(2.2, 3.4, 4);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xffc6dc, 1.0);
    rim.position.set(-3, 2, -2.5);
    scene.add(rim);

    const rig = buildAxy();
    scene.add(rig.root);
    scene.add(rig.bed);
    if (portrait) {
      rig.shadow.visible = false;
      for (const l of rig.legs) l.visible = false;
    }

    const S: AnimState = {
      t: Math.random() * 10,
      walk: 0,
      lie: propsRef.current.pose === 'lie' ? 1 : 0,
      yaw: 0,
      gx: 0,
      gy: 0,
      eyeY: 1,
      eyeX: 1,
      mouthOpen: 0,
      smileX: 1,
      smileY: 1,
      armL: 0.3,
      armR: 0.3,
      armSwing: 0,
      nextBlink: 2 + Math.random() * 3,
      blink: 0,
      actKey: null,
      act: null,
      actT0: 0,
      startleAt: -99,
      startle: 0,
      bedP: propsRef.current.pose === 'bed' ? 1 : 0,
      hov: 0,
      season: seasonOf(new Date()),
      seasonAt: 0,
    };

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let lost = false;
    const onLost = (e: Event) => {
      e.preventDefault();
      lost = true;
      propsRef.current.onFail?.();
    };
    canvas.addEventListener('webglcontextlost', onLost);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (lost) return;
      const rawDt = Math.min(0.1, (now - last) / 1000);
      last = now;
      acc += rawDt;
      if (acc < 1 / 45) return; // ~45 fps no máximo
      const dt = acc;
      acc = 0;
      S.t += dt;
      step(rig, S, propsRef.current, canvas, portrait, dt);
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('webglcontextlost', onLost);
      rig.dispose();
      scene.traverse((o) => {
        if (o instanceof THREE.Sprite) o.material.dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss();
      if (canvas.parentNode === host) host.removeChild(canvas);
    };
  }, [size, variant]);

  return <div ref={mount} className={`mx3 ${className ?? ''}`} style={{ width: size, height: size, lineHeight: 0 }} aria-hidden />;
}

// ===================================================================== animação

function step(rig: Rig, S: AnimState, P: Mascot3DProps, canvas: HTMLCanvasElement, portrait: boolean, dt: number): void {
  const t = S.t;
  const look = LOOKS[P.mood];
  const walking = P.mood === 'walking';
  const sleepingMood = P.mood === 'sleeping' || P.mood === 'sleepy';
  const dir = P.facing === 'right' ? 1 : -1;

  // ---- travessura em curso
  if (P.action && P.action.key !== S.actKey) {
    S.actKey = P.action.key;
    S.act = P.action.name;
    S.actT0 = t;
  } else if (!P.action && S.act) {
    S.act = null;
    S.actKey = null;
  }
  let p = 0;
  if (S.act) {
    p = (t - S.actT0) / (ANTIC_MS[S.act] / 1000);
    if (p >= 1) {
      S.act = null;
      p = 0;
    }
  }
  const act = S.act;

  // ---- rato
  const cur = getCursor();
  const r = canvas.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height * (portrait ? 0.4 : 0.35);
  const fresh = cur.at > 0 && performance.now() - cur.at < 8000;
  let gaze = { x: 0, y: 0 };
  const follow = P.followCursor === true;
  if (follow && fresh && !sleepingMood) gaze = gazeFromOffset(cur.x - cx, cur.y - cy);
  const dist = Math.hypot(cur.x - cx, cur.y - cy);
  // susto: rato rápido muito perto
  if (follow && fresh && dist < 110 && cur.speed > 1400 && t - S.startleAt > 7 && !sleepingMood && !act) S.startleAt = t;
  const startleP = clamp((t - S.startleAt) / 0.9, 0, 1);
  const startling = t - S.startleAt < 0.9;
  S.startle = startling ? Math.sin(startleP * Math.PI) : 0;

  // ---- deitado?
  const napLie = false;
  const lieTarget = P.pose === 'lie' || napLie ? 1 : 0;
  S.lie = damp(S.lie, lieTarget, 4.5, dt);
  const lie = S.lie;

  // ---- cama: vira-se de costas, tira a caminha, pousa-a no chão e deita-se de barriga para cima
  S.bedP = clamp(S.bedP + (P.pose === 'bed' ? 1 / 4.4 : -1 / 2.4) * dt, 0, 1);
  const bp = S.bedP;
  const inBed = bp > 0;
  const bedBlend = clamp(bp / 0.08, 0, 1);
  const grow = smoothstep(0.1, 0.3, bp);
  const lower = smoothstep(0.3, 0.58, bp);
  const slide = smoothstep(0.55, 0.85, bp);
  const lying = smoothstep(0.6, 0.9, bp);
  const turnBack = smoothstep(0, 0.2, bp) * (1 - smoothstep(0.55, 0.85, bp));
  const cover = smoothstep(0.9, 1, bp);

  // ---- olhar e viragem do corpo
  let gTargetX = gaze.x;
  let gTargetY = gaze.y;
  if (look.eyes === 'up') gTargetY = -0.6;
  if (act === 'stare') {
    gTargetX = -0.45 * dir;
    gTargetY = -0.55;
  }
  if (lie > 0.5 || bp > 0.4) {
    gTargetX = 0;
    gTargetY = 0;
  }
  S.gx = damp(S.gx, gTargetX, 7, dt);
  S.gy = damp(S.gy, gTargetY, 7, dt);

  let yawTarget = walking ? dir * 1.2 : dir * 0.5 + S.gx * 0.55;
  if (P.pose === 'lie') yawTarget = dir * 0.15;
  if (act === 'peek') yawTarget = dir * 0.2;
  S.yaw = damp(S.yaw, yawTarget, 5, dt);
  const yawFinal = S.yaw * (1 - bedBlend) + Math.PI * turnBack * bedBlend;

  // ---- parâmetros adicionais da travessura
  let hop = 0;
  let roll = 0;
  let pitch = 0;
  let spin = 0;
  let headPitch = 0;
  let headRoll = 0;
  let armsUp = 0;
  let squish = 0;
  let eyeOverride: number | null = null;
  let mouthOverride: MouthKind | null = null;
  let tailBoost = 1;
  let gillFlare = 0;
  let fxZ = false;
  let bodyDrop = 0;

  switch (act) {
    case 'dance':
      hop = Math.abs(Math.sin(t * 9)) * 0.14;
      roll = Math.sin(t * 4.5) * 0.2;
      spin = Math.sin(t * 3) * 0.55;
      armsUp = 1;
      tailBoost = 2.2;
      mouthOverride = 'grin';
      eyeOverride = 0.4;
      gillFlare = 0.5;
      squish = Math.sin(t * 18) * 0.03;
      break;
    case 'sneeze': {
      const build = smoothstep(0, 0.45, p) * (1 - smoothstep(0.45, 0.5, p));
      const burst = smoothstep(0.45, 0.52, p) * (1 - smoothstep(0.52, 0.85, p));
      headPitch = -0.45 * build + 0.75 * burst;
      pitch = 0.18 * burst;
      eyeOverride = 0.1;
      mouthOverride = build > 0.2 || burst > 0.2 ? 'o' : null;
      gillFlare = burst * 1.2;
      squish = -0.1 * burst + 0.05 * build;
      hop = burst * 0.1;
      break;
    }
    case 'trip': {
      const fall = smoothstep(0.1, 0.38, p) * (1 - smoothstep(0.55, 0.95, p));
      pitch = 0.95 * fall + Math.sin(p * 30) * 0.03 * (1 - fall);
      armsUp = 0.5 * (1 - smoothstep(0, 0.3, p));
      eyeOverride = 1.3;
      mouthOverride = 'o';
      squish = 0.1 * smoothstep(0.35, 0.45, p) * (1 - smoothstep(0.45, 0.7, p));
      break;
    }
    case 'chaseTail':
      spin = ease(p) * Math.PI * 2 * 3 * dir * (1 - 0.0);
      headPitch = 0.3;
      tailBoost = 2.4;
      mouthOverride = 'grin';
      roll = Math.sin(t * 6) * 0.05;
      hop = Math.abs(Math.sin(t * 6)) * 0.04;
      break;
    case 'stare':
      eyeOverride = 1.2;
      headRoll = 0.12 * Math.sin(t * 0.8);
      mouthOverride = 'flat';
      break;
    case 'suddenNap': {
      const sag = smoothstep(0, 0.28, p);
      headPitch = 0.55 * sag * (1 - smoothstep(0.86, 0.9, p));
      pitch = 0.12 * sag * (1 - smoothstep(0.86, 0.9, p));
      squish = -0.05 * sag;
      eyeOverride = 1 - 0.9 * sag + (p > 0.88 ? 1.2 * smoothstep(0.88, 0.9, p) : 0);
      fxZ = p > 0.25 && p < 0.86;
      if (p > 0.86) {
        hop = Math.sin(smoothstep(0.86, 0.95, p) * Math.PI) * 0.2;
        mouthOverride = 'o';
      }
      break;
    }
    case 'stretch': {
      const up = smoothstep(0, 0.3, p) * (1 - smoothstep(0.7, 1, p));
      armsUp = up;
      squish = 0.1 * up;
      headPitch = -0.3 * up;
      eyeOverride = 1 - 0.85 * up;
      mouthOverride = up > 0.4 ? 'o' : null;
      roll = Math.sin(t * 22) * 0.025 * smoothstep(0.7, 0.8, p) * (1 - smoothstep(0.8, 1, p));
      break;
    }
    case 'peek': {
      const lean = Math.sin(clamp(p, 0, 1) * Math.PI);
      roll = -dir * 0.32 * lean;
      headRoll = dir * 0.3 * lean;
      eyeOverride = 1.2;
      hop = 0;
      break;
    }
    case 'flip': {
      const e = ease(clamp(p, 0, 1));
      hop = Math.sin(clamp(p, 0, 1) * Math.PI) * 0.55;
      pitch = -Math.PI * 2 * e * dir * -1;
      armsUp = 1;
      mouthOverride = 'grin';
      eyeOverride = 0.4;
      break;
    }
    case 'dizzy':
      roll = Math.sin(t * 3.2) * 0.14;
      headRoll = Math.sin(t * 5.4) * 0.28;
      spin = Math.sin(t * 2.1) * 0.35;
      eyeOverride = 0.55;
      mouthOverride = 'o';
      gillFlare = -0.4;
      break;
    case 'faint': {
      const fall = smoothstep(0.08, 0.26, p) * (1 - smoothstep(0.78, 0.96, p));
      pitch = -1.45 * fall;
      armsUp = 0.55 * smoothstep(0.02, 0.1, p) * (1 - smoothstep(0.2, 0.3, p));
      eyeOverride = p < 0.1 ? 1.2 : 0.09;
      mouthOverride = p < 0.1 ? 'o' : 'tiny';
      headPitch = -0.3 * fall;
      bodyDrop = 0.42 * fall;
      break;
    }
    default:
      break;
  }
  if (S.startle > 0) {
    hop += S.startle * 0.22;
    eyeOverride = 1.35;
    mouthOverride = 'o';
    armsUp = Math.max(armsUp, S.startle * 0.7);
    gillFlare = Math.max(gillFlare, S.startle);
  }

  // ---- rato por cima: encolhe-se e fica atento
  S.hov = damp(S.hov, P.hover ? 1 : 0, 9, dt);
  const hov = S.hov;
  if (hov > 0.05 && !act && !sleepingMood) {
    if (eyeOverride === null) eyeOverride = 1.2;
    if (mouthOverride === null) mouthOverride = 'tiny';
    headPitch += 0.2 * hov;
    gillFlare -= 0.5 * hov;
  }

  // ---- urgência: compromisso quase a começar
  const urg = sleepingMood ? 0 : (P.urgency ?? 0);
  if (urg >= 2 && !act) {
    if (eyeOverride === null) eyeOverride = 1.18;
    if (mouthOverride === null) mouthOverride = 'o';
    gillFlare = Math.max(gillFlare, 0.8);
    hop += Math.abs(Math.sin(t * 16)) * 0.03;
  }

  // ---- andar
  S.walk += dt * (walking ? 8 * (urg >= 1 ? 1.7 : 1) : 0);
  const walkAmt = walking ? 1 : 0;
  const stepBob = walking ? Math.abs(Math.sin(S.walk)) * 0.07 : 0;
  const breath = Math.sin(t * (sleepingMood ? 1.3 : 2.1));

  // ---- raiz / corpo
  const root = rig.root;
  root.rotation.y = yawFinal + spin;
  rig.lie.rotation.z = lie * (Math.PI / 2) * -dir * -1;
  rig.lie.rotation.x = -(Math.PI / 2 - 0.6) * lying;
  rig.lie.rotation.y = -(Math.PI / 2) * lying;
  rig.lie.position.y = lie * 0.06 + lying * -0.2;
  rig.lie.scale.setScalar(1 - 0.15 * lying);
  // caminha
  rig.bed.visible = inBed;
  rig.bed.scale.setScalar(Math.max(0.001, grow));
  rig.bed.rotation.x = -(1 - lower) * (Math.PI / 2);
  rig.bed.position.set(0, 0.25 + (-0.86 - 0.25) * lower, 0.62 * (1 - slide));
  rig.blanket.visible = cover > 0.01;
  rig.blanket.scale.set(0.7 * cover + 0.001, 0.1 * cover + 0.001, 0.6 * cover + 0.001);
  rig.body.position.y = (hop + stepBob + breath * 0.012) * (1 - lie * 0.7) - bodyDrop;
  rig.body.rotation.x = pitch + (look.droop && !lie ? 0.05 : 0);
  rig.body.rotation.z = roll + Math.sin(S.walk) * 0.06 * walkAmt;
  rig.body.scale.set(1 - squish * 0.5 + breath * 0.008, 1 + squish + breath * 0.012, 1 - squish * 0.5);
  root.scale.setScalar(1 - 0.13 * hov);
  rig.shadow.scale.set((1 - hop * 1.2 + lie * 0.35) * (1 + bp * 0.9), 1 - hop * 1.2, 1);
  (rig.shadow.material as THREE.MeshBasicMaterial).opacity = 1 - hop * 1.5;

  // ---- cabeça
  const maxYaw = 0.55;
  const hy = clamp(S.gx * maxYaw, -maxYaw, maxYaw) - S.yaw * 0.25 * (walking ? 0 : 1);
  const hp = S.gy * 0.35 + headPitch + (look.droop ? 0.12 : 0) + (sleepingMood ? 0.18 : 0);
  rig.head.rotation.set(hp, hy * (lie > 0.5 ? 0 : 1), headRoll + Math.sin(t * 0.9) * 0.02);

  // ---- olhos
  S.nextBlink -= dt;
  if (S.nextBlink <= 0) {
    S.blink = 0.14;
    S.nextBlink = 2.2 + Math.random() * 3.6;
  }
  let blinkF = 1;
  if (S.blink > 0) {
    S.blink -= dt;
    blinkF = 1 - Math.sin(clamp(1 - S.blink / 0.14, 0, 1) * Math.PI) * 0.92;
  }
  let eyeTargetY = look.eyes === 'wide' ? 1.2 : look.eyes === 'happy' ? 0.36 : look.eyes === 'closed' ? 0.09 : 1;
  let eyeTargetX = look.eyes === 'happy' ? 1.2 : look.eyes === 'closed' ? 1.25 : 1;
  if (bp > 0.6 && eyeOverride === null) eyeOverride = 0.09;
  if (eyeOverride !== null) {
    eyeTargetY = eyeOverride;
    eyeTargetX = eyeOverride < 0.5 ? 1.2 : 1;
  }
  S.eyeY = damp(S.eyeY, eyeTargetY, 16, dt);
  S.eyeX = damp(S.eyeX, eyeTargetX, 16, dt);
  const ey = S.eyeY * (S.eyeY > 0.5 && !act ? blinkF : 1);
  rig.eyes.forEach((g, i) => {
    g.scale.set(S.eyeX, Math.max(0.08, ey), 1);
    // os olhos deslizam pela cara na direcção do olhar
    g.position.x = rig.eyeBase[i].x + S.gx * 0.035;
    g.position.y = rig.eyeBase[i].y - S.gy * 0.03;
  });

  // ---- boca
  const mk: MouthKind = mouthOverride ?? look.mouth;
  const open = mk === 'o' ? 1 : mk === 'grin' ? 0.55 : 0;
  S.mouthOpen = damp(S.mouthOpen, open, 14, dt);
  const sx = mk === 'grin' ? 1.5 : mk === 'tiny' ? 0.55 : mk === 'o' ? 0.01 : 1;
  const sy = mk === 'flat' ? 0.08 : mk === 'grin' ? 1.6 : mk === 'tiny' ? 0.6 : mk === 'o' ? 0.01 : 1;
  S.smileX = damp(S.smileX, sx, 14, dt);
  S.smileY = damp(S.smileY, sy, 14, dt);
  rig.smile.scale.set(Math.max(0.01, S.smileX), Math.max(0.01, S.smileY), 1);
  rig.openMouth.visible = S.mouthOpen > 0.06;
  rig.openMouth.scale.set(0.035 + S.mouthOpen * 0.03 + (mk === 'grin' ? 0.03 : 0), 0.01 + S.mouthOpen * 0.05, 0.02);
  rig.openMouth.position.y = mk === 'o' ? 0.09 : 0.13;

  // ---- guelras
  rig.gills.forEach((g, idx) => {
    const side = g.userData.side as number;
    const i = g.userData.i as number;
    const rest = g.userData.rest as number;
    const panic = urg >= 2 && !act;
    const wave = Math.sin(t * (sleepingMood ? 1.4 : panic ? 22 : 3.2) + i * 0.9 + (side > 0 ? 0.4 : 0)) * (sleepingMood ? 0.05 : panic ? 0.3 : 0.11);
    const droop = look.droop ? 0.5 : 0;
    const flare = gillFlare * 0.45;
    const ang = rest + wave + droop - flare + (act === 'dance' ? Math.sin(t * 9 + i) * 0.12 : 0);
    g.rotation.z = -side * ang;
    g.rotation.x = -0.25 + Math.sin(t * 2.4 + idx) * 0.04;
  });

  // ---- braços
  let armTarget = 0.28;
  let armSwingTarget = 0;
  let waveR = 0;
  if (look.arms === 'up') armTarget = 2.45;
  if (look.arms === 'wave') armTarget = 0.28;
  if (look.arms === 'swing') armSwingTarget = 1;
  if (armsUp > 0) armTarget = Math.max(armTarget, 0.28 + armsUp * 2.2);
  const dancing = act === 'dance';
  if (look.arms === 'wave') waveR = 1;
  S.armSwing = damp(S.armSwing, armSwingTarget, 8, dt);
  S.armL = damp(S.armL, armTarget + (look.arms === 'up' || dancing ? Math.sin(t * 10) * 0.18 : 0), 10, dt);
  const armRTarget = waveR ? 2.4 + Math.sin(t * 9) * 0.3 : armTarget + (look.arms === 'up' || dancing ? Math.sin(t * 10 + 1) * 0.18 : 0);
  S.armR = damp(S.armR, armRTarget, 10, dt);
  rig.arms[0].rotation.z = -S.armL;
  rig.arms[1].rotation.z = S.armR;
  rig.arms[0].rotation.x = Math.sin(S.walk) * 0.7 * S.armSwing;
  rig.arms[1].rotation.x = -Math.sin(S.walk) * 0.7 * S.armSwing;
  if (inBed) {
    const back = 1.0 * turnBack * (1 - lower);
    rig.arms[0].rotation.x = back;
    rig.arms[1].rotation.x = back;
  }
  if (act === 'trip') {
    rig.arms[0].rotation.x = Math.sin(t * 22) * 0.8;
    rig.arms[1].rotation.x = -Math.sin(t * 22) * 0.8;
  }

  // ---- pernas
  rig.legs[0].rotation.x = Math.sin(S.walk) * 0.75 * walkAmt;
  rig.legs[1].rotation.x = -Math.sin(S.walk) * 0.75 * walkAmt;
  if (act === 'dance') {
    rig.legs[0].rotation.x = Math.sin(t * 9) * 0.5;
    rig.legs[1].rotation.x = -Math.sin(t * 9) * 0.5;
  }

  // ---- cauda
  const tailAmp = (walking ? 0.3 : 0.14) * tailBoost * (sleepingMood ? 0.3 : 1);
  const tailSpeed = (walking ? 7 : 2.4) * (act === 'chaseTail' || act === 'dance' ? 1.8 : 1);
  rig.tail.forEach((seg, i) => {
    seg.rotation.y = Math.sin(t * tailSpeed - i * 0.75) * tailAmp * (0.7 + i * 0.18);
    seg.rotation.x = -0.12 + (i === 0 ? -0.18 - lying * (Math.PI / 2 - 0.3) : 0);
  });

  // ---- efeitos
  const showZ = look.fx === 'zzz' || fxZ || bp > 0.9;
  rig.fxZ.forEach((sp, i) => {
    sp.visible = showZ;
    if (!showZ) return;
    const ph = (t * 0.45 + i / 3) % 1;
    if (bp > 0.9) sp.position.set(0.7 + ph * 0.35, 0.1 + ph * 0.7, 0.2);
    else sp.position.set(0.55 + ph * 0.35, 1.0 + ph * 0.7, 0.2);
    const s = 0.16 + ph * 0.22;
    sp.scale.set(s, s, 1);
    sp.material.opacity = Math.sin(ph * Math.PI);
  });
  rig.fxStars.forEach((m, i) => {
    const on = look.fx === 'sparkles';
    m.visible = on;
    if (!on) return;
    const a = t * 1.6 + (i / rig.fxStars.length) * Math.PI * 2;
    m.position.set(Math.cos(a) * 0.95, 1.05 + Math.sin(t * 2 + i) * 0.15 + (i % 2) * 0.25, Math.sin(a) * 0.5 + 0.2);
    m.rotation.set(t * 2 + i, t * 1.5, 0);
    const s = 0.8 + Math.sin(t * 5 + i) * 0.3;
    m.scale.setScalar(s);
  });
  rig.fxThink.forEach((m, i) => {
    const on = look.fx === 'think';
    m.visible = on;
    if (on) m.position.set(0.7 + i * 0.16, 1.15 + i * 0.2 + Math.sin(t * 2 + i) * 0.02, 0.2);
  });
  rig.fxSweat.visible = look.fx === 'sweat' || urg >= 2;
  if (rig.fxSweat.visible) rig.fxSweat.position.set(-0.62, 1.15 - ((t * 0.6) % 1) * 0.18, 0.4);
  rig.fx.rotation.y = 0;

  // ---- acessórios
  if (t - S.seasonAt > 1.5) {
    S.seasonAt = t;
    S.season = P.season ?? seasonOf(new Date());
  }
  const party = Boolean(P.party);
  rig.sun.visible = S.season === 'summer';
  rig.scarf.visible = S.season === 'autumn';
  rig.beanie.visible = S.season === 'winter' && !party;
  for (const b of rig.boots) b.visible = S.season === 'spring';
  rig.hat.visible = party;
  rig.watch.visible = urg >= 3;
  if (rig.watch.visible) rig.watchHand.rotation.z = -t * 6;
  rig.dizzyStars.forEach((m, i) => {
    const on = act === 'dizzy';
    m.visible = on;
    if (!on) return;
    const a = t * 3.4 + (i / rig.dizzyStars.length) * Math.PI * 2;
    m.position.set(Math.cos(a) * 0.62, 1.52 + Math.sin(a * 2) * 0.03 - rig.body.position.y * 0, Math.sin(a) * 0.4);
    m.rotation.set(t * 3, t * 2, 0);
    m.scale.setScalar(0.85);
  });

  // cabeça do retrato: pequeno balanço para parecer viva
  if (portrait) rig.root.position.y = Math.sin(t * 1.6) * 0.015;
}

/** Só para testes de fumo fora do navegador. */
export const __internals = { buildAxy, step };
