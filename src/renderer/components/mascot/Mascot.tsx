import { useId, useState } from 'react';
import type { Mood } from '../../../shared/messages';
import type { Season } from '../../../shared/personality';
import { Mascot3D } from './Mascot3D';
import type { AxyAction } from './Mascot3D';
import './mascot.css';

export type { AxyAction };

/**
 * Axy — o axolote assistente do Axylendar.
 *
 * Este componente é a ÚNICA peça que conhece o desenho do personagem. O resto da aplicação
 * só usa `<Mascot mood size variant />`. Para o substituir no futuro por um personagem 3D
 * (three.js / Lottie / Rive), basta manter esta mesma interface de props.
 */
export interface MascotProps {
  mood: Mood;
  /** Largura em píxeis. */
  size?: number;
  /** "full" = corpo inteiro; "portrait" = só cabeça (avatar do painel do assistente). */
  variant?: 'full' | 'portrait';
  /** "lie" = deitado de lado; "bed" = monta a caminha e dorme de barriga para cima (só em 3D). */
  pose?: 'stand' | 'lie' | 'bed';
  /** Lado para onde olha/caminha. */
  facing?: 'left' | 'right';
  className?: string;
  /** Travessura em curso (só na versão 3D). */
  action?: AxyAction | null;
  /** Segue o rato com a cabeça e os olhos (só na versão 3D). */
  followCursor?: boolean;
  /** 0 = calmo … 3 = cronómetro às costas (só 3D). */
  urgency?: 0 | 1 | 2 | 3;
  /** Rato por cima: encolhe-se e fica atento (só 3D). */
  hover?: boolean;
  /** Chapéu de festa (só 3D). */
  party?: boolean;
  /** Estação (por omissão, a actual) (só 3D). */
  season?: Season;
}

type Eyes = 'open' | 'wide' | 'happy' | 'closed' | 'up';
type Mouth = 'smile' | 'grin' | 'o' | 'flat' | 'tiny';
type Brows = 'none' | 'worried' | 'raised';
type Arms = 'rest' | 'wave' | 'up' | 'swing';
type Fx = 'none' | 'zzz' | 'sparkles' | 'sweat' | 'think';

interface Face {
  eyes: Eyes;
  mouth: Mouth;
  brows: Brows;
  arms: Arms;
  fx: Fx;
}

const FACES: Record<Mood, Face> = {
  idle: { eyes: 'open', mouth: 'smile', brows: 'none', arms: 'rest', fx: 'none' },
  happy: { eyes: 'open', mouth: 'smile', brows: 'none', arms: 'rest', fx: 'none' },
  excited: { eyes: 'wide', mouth: 'grin', brows: 'raised', arms: 'rest', fx: 'none' },
  celebrating: { eyes: 'happy', mouth: 'grin', brows: 'none', arms: 'up', fx: 'sparkles' },
  thinking: { eyes: 'up', mouth: 'flat', brows: 'raised', arms: 'rest', fx: 'think' },
  surprised: { eyes: 'wide', mouth: 'o', brows: 'raised', arms: 'rest', fx: 'none' },
  worried: { eyes: 'open', mouth: 'tiny', brows: 'worried', arms: 'rest', fx: 'sweat' },
  sleepy: { eyes: 'closed', mouth: 'tiny', brows: 'none', arms: 'rest', fx: 'none' },
  sleeping: { eyes: 'closed', mouth: 'tiny', brows: 'none', arms: 'rest', fx: 'zzz' },
  waving: { eyes: 'open', mouth: 'grin', brows: 'none', arms: 'wave', fx: 'none' },
  walking: { eyes: 'open', mouth: 'smile', brows: 'none', arms: 'swing', fx: 'none' },
};

const INK = '#2A2233';
const MOUTH = '#8E3350';

function EyesLayer({ eyes }: { eyes: Eyes }) {
  if (eyes === 'happy') {
    return (
      <g className="mx-eyes-static" fill="none" stroke={INK} strokeWidth="4.6" strokeLinecap="round">
        <path d="M65 90 Q76 75 87 90" />
        <path d="M113 90 Q124 75 135 90" />
      </g>
    );
  }
  if (eyes === 'closed') {
    return (
      <g className="mx-eyes-static" fill="none" stroke={INK} strokeWidth="4.2" strokeLinecap="round">
        <path d="M66 86 Q76 95 86 86" />
        <path d="M114 86 Q124 95 134 86" />
      </g>
    );
  }
  const r = eyes === 'wide' ? 11.5 : 9.5;
  const dx = eyes === 'up' ? 3 : 0;
  const dy = eyes === 'up' ? -4 : 0;
  const eye = (cx: number) => (
    <g className="mx-eye">
      <circle cx={cx + dx} cy={86 + dy} r={r} fill={INK} />
      <circle cx={cx + dx - 3.4} cy={86 + dy - 3.6} r={r * 0.34} fill="#fff" />
      <circle cx={cx + dx + 3.6} cy={86 + dy + 4} r={r * 0.15} fill="#fff" opacity="0.75" />
    </g>
  );
  return (
    <g className="mx-eyes-open">
      {eye(76)}
      {eye(124)}
    </g>
  );
}

function MouthLayer({ mouth }: { mouth: Mouth }) {
  switch (mouth) {
    case 'grin':
      return (
        <g>
          <path d="M84 101 Q100 134 116 101 Z" fill={MOUTH} stroke={MOUTH} strokeWidth="3" strokeLinejoin="round" />
          <path d="M91 115 Q100 107 109 115 Q100 125 91 115 Z" fill="#FF8FA6" />
        </g>
      );
    case 'o':
      return <ellipse cx="100" cy="112" rx="6.5" ry="8.5" fill={MOUTH} />;
    case 'flat':
      return <path d="M90 110 Q100 106 111 111" fill="none" stroke={MOUTH} strokeWidth="3.6" strokeLinecap="round" />;
    case 'tiny':
      return <path d="M93 109 Q100 113 107 109" fill="none" stroke={MOUTH} strokeWidth="3.4" strokeLinecap="round" />;
    default:
      return <path d="M85 104 Q100 120 115 104" fill="none" stroke={MOUTH} strokeWidth="4" strokeLinecap="round" />;
  }
}

function BrowsLayer({ brows }: { brows: Brows }) {
  if (brows === 'none') return null;
  const common = { fill: 'none', stroke: '#7A3B52', strokeWidth: 3.2, strokeLinecap: 'round' as const };
  if (brows === 'worried') {
    return (
      <g {...common}>
        <path d="M63 75 L87 66" />
        <path d="M113 66 L137 75" />
      </g>
    );
  }
  return (
    <g {...common}>
      <path d="M64 69 Q76 62 87 68" />
      <path d="M113 63 Q124 54 136 61" />
    </g>
  );
}

function Star({ x, y, s, delay }: { x: number; y: number; s: number; delay: number }) {
  return (
    <path
      className="mx-star"
      style={{ animationDelay: `${delay}s`, transformOrigin: "50% 50%" }}
      d={`M${x} ${y - s} Q${x + s * 0.18} ${y - s * 0.18} ${x + s} ${y} Q${x + s * 0.18} ${y + s * 0.18} ${x} ${y + s} Q${x - s * 0.18} ${y + s * 0.18} ${x - s} ${y} Q${x - s * 0.18} ${y - s * 0.18} ${x} ${y - s} Z`}
      fill="#F6B93B"
    />
  );
}

function FxLayer({ fx }: { fx: Fx }) {
  switch (fx) {
    case 'zzz':
      return (
        <g fill="#7C6CF0" fontWeight="800" fontFamily="inherit">
          <text className="mx-z" x="150" y="52" fontSize="15" style={{ animationDelay: '0s' }}>z</text>
          <text className="mx-z" x="162" y="38" fontSize="19" style={{ animationDelay: '0.9s' }}>z</text>
          <text className="mx-z" x="176" y="22" fontSize="24" style={{ animationDelay: '1.8s' }}>Z</text>
        </g>
      );
    case 'sparkles':
      return (
        <g>
          <Star x={26} y={34} s={11} delay={0} />
          <Star x={176} y={40} s={9} delay={0.3} />
          <Star x={16} y={118} s={7} delay={0.6} />
          <Star x={186} y={116} s={10} delay={0.15} />
        </g>
      );
    case 'sweat':
      return <path className="mx-sweat" d="M150 48 Q158 60 150 68 Q142 60 150 48 Z" fill="#8CD3F5" />;
    case 'think':
      return (
        <g fill="#fff" stroke="#D9D0E6" strokeWidth="1.5">
          <circle className="mx-dot" cx="152" cy="46" r="3.5" style={{ animationDelay: '0s' }} />
          <circle className="mx-dot" cx="163" cy="34" r="5" style={{ animationDelay: '0.25s' }} />
          <circle className="mx-dot" cx="178" cy="18" r="8" style={{ animationDelay: '0.5s' }} />
        </g>
      );
    default:
      return null;
  }
}

export function Mascot2D({ mood, size = 120, variant = 'full', pose = 'stand', facing = 'left', className }: MascotProps) {
  const uid = useId().replace(/:/g, '');
  const face = FACES[mood];
  const viewBox = variant === 'portrait' ? '0 16 200 140' : '0 0 200 190';
  const height = variant === 'portrait' ? (size * 140) / 200 : (size * 190) / 200;

  const bodyG = `mx-body-${uid}`;
  const headG = `mx-head-${uid}`;
  const gillG = `mx-gill-${uid}`;
  const bellyG = `mx-belly-${uid}`;

  const gillStalks = (
    <>
      <path d="M52 66 Q28 46 15 35" />
      <path d="M45 83 Q21 78 7 75" />
      <path d="M47 99 Q24 107 9 117" />
    </>
  );
  const gillTips = (
    <>
      <circle cx="14" cy="34" r="6" />
      <circle cx="6" cy="75" r="6" />
      <circle cx="8" cy="118" r="6" />
    </>
  );

  return (
    <div
      className={`mx mood-${mood} arms-${face.arms} ${variant === 'portrait' ? 'mx-portrait' : ''} pose-${pose} face-${facing} ${className ?? ''}`}
      style={{ width: size, height }}
      role="img"
      aria-label="Axy, o assistente"
    >
      <svg viewBox={viewBox} width="100%" height="100%" style={{ overflow: 'visible' }}>
        <defs>
          <radialGradient id={bodyG} cx="0.35" cy="0.25" r="0.95">
            <stop offset="0" stopColor="#FFEFF2" />
            <stop offset="0.55" stopColor="#FFC8D5" />
            <stop offset="1" stopColor="#F4A0B7" />
          </radialGradient>
          <radialGradient id={headG} cx="0.32" cy="0.22" r="1">
            <stop offset="0" stopColor="#FFF3F5" />
            <stop offset="0.5" stopColor="#FFCDD9" />
            <stop offset="1" stopColor="#F6A6BC" />
          </radialGradient>
          <linearGradient id={gillG} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#FF9AB0" />
            <stop offset="1" stopColor="#EF5278" />
          </linearGradient>
          <radialGradient id={bellyG} cx="0.5" cy="0.3" r="0.8">
            <stop offset="0" stopColor="#FFFAFB" />
            <stop offset="1" stopColor="#FFE1E8" />
          </radialGradient>
        </defs>

        {/* cauda */}
        <g className="mx-tail">
          <path d="M138 152 C176 156 196 136 190 108 C180 128 166 132 142 130 Z" fill={`url(#${bodyG})`} />
          <path d="M146 140 C168 140 180 132 186 118" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="3" strokeLinecap="round" />
        </g>

        {/* brânquias (atrás da cabeça) */}
        <g className="mx-gills mx-gills-l">
          <g fill="none" stroke={`url(#${gillG})`} strokeWidth="10" strokeLinecap="round">
            {gillStalks}
          </g>
          <g fill="#FFB3C4">{gillTips}</g>
        </g>
        <g className="mx-gills mx-gills-r">
          <g transform="translate(200 0) scale(-1 1)">
            <g fill="none" stroke={`url(#${gillG})`} strokeWidth="10" strokeLinecap="round">
              {gillStalks}
            </g>
            <g fill="#FFB3C4">{gillTips}</g>
          </g>
        </g>

        {/* pés */}
        <g className="mx-feet" fill="#F4A9BD">
          <ellipse className="mx-foot mx-foot-l" cx="78" cy="176" rx="15" ry="8" />
          <ellipse className="mx-foot mx-foot-r" cx="122" cy="176" rx="15" ry="8" />
        </g>

        {/* tronco */}
        <g className="mx-torso">
          <ellipse cx="100" cy="146" rx="45" ry="35" fill={`url(#${bodyG})`} />
          <ellipse cx="100" cy="153" rx="28" ry="23" fill={`url(#${bellyG})`} />
        </g>

        {/* braços */}
        <g className="mx-arm mx-arm-l" style={{ transformOrigin: '50% 0%' }}>
          <ellipse cx="68" cy="150" rx="9.5" ry="17" fill={`url(#${bodyG})`} />
          <circle cx="68" cy="164" r="7" fill="#F8B7C8" />
        </g>
        <g className="mx-arm mx-arm-r" style={{ transformOrigin: '50% 0%' }}>
          <ellipse cx="132" cy="150" rx="9.5" ry="17" fill={`url(#${bodyG})`} />
          <circle cx="132" cy="164" r="7" fill="#F8B7C8" />
        </g>

        {/* cabeça */}
        <g className="mx-head">
          <ellipse cx="100" cy="84" rx="60" ry="47" fill={`url(#${headG})`} />
          <ellipse cx="78" cy="56" rx="24" ry="9" fill="#fff" opacity="0.38" transform="rotate(-18 78 56)" />
          <circle cx="62" cy="101" r="8.5" fill="#FF7D9C" opacity="0.36" />
          <circle cx="138" cy="101" r="8.5" fill="#FF7D9C" opacity="0.36" />
          <EyesLayer eyes={face.eyes} />
          <BrowsLayer brows={face.brows} />
          <MouthLayer mouth={face.mouth} />
        </g>

        {pose === 'lie' ? (
          <g transform="rotate(-90 100 95) translate(-6 14)">
            <FxLayer fx={face.fx} />
          </g>
        ) : (
          <FxLayer fx={face.fx} />
        )}
      </svg>
      {variant === 'full' && <div className="mx-shadow" />}
    </div>
  );
}

let webglOk: boolean | null = null;
function hasWebGL(): boolean {
  if (webglOk !== null) return webglOk;
  try {
    const c = document.createElement('canvas');
    webglOk = Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    webglOk = false;
  }
  return webglOk;
}

/**
 * O Axy. Usa o modelo 3D (three.js) e, se o WebGL não estiver disponível ou falhar,
 * recorre ao desenho 2D (SVG).
 */
export function Mascot(props: MascotProps) {
  const [failed, setFailed] = useState(false);
  const { mood, size = 120, variant = 'full', pose = 'stand', facing = 'left', className, action, followCursor, urgency, hover, party, season } = props;
  if (failed || !hasWebGL()) return <Mascot2D {...props} pose={pose === 'bed' ? 'lie' : pose} />;
  return (
    <Mascot3D
      mood={mood}
      size={size}
      variant={variant}
      pose={pose}
      facing={facing}
      className={className}
      action={action}
      followCursor={followCursor}
      urgency={urgency}
      hover={hover}
      party={party}
      season={season}
      onFail={() => {
        webglOk = false;
        setFailed(true);
      }}
    />
  );
}
