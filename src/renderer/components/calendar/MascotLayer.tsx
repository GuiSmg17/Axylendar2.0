import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, RefObject } from 'react';
import type { Mood } from '../../../shared/messages';
import { ANTIC_MS, anticLine, needsAt, pickAntic, pickComment } from '../../../shared/personality';
import { Mascot } from '../mascot/Mascot';
import type { AxyAction } from '../mascot/Mascot';

interface Props {
  gridRef: RefObject<HTMLDivElement | null>;
  /** Dia (YYYY-MM-DD) onde o personagem está. */
  targetKey: string;
  /** Mês visível (YYYY-MM): ao mudar de mês o personagem não "viaja", aparece. */
  monthKey: string;
  mood: Mood;
  bubble: { id: number; text: string };
  burst: number;
  onPoke: () => void;
  /** Compromissos de hoje por concluir (para os comentários do Axy). */
  pending?: number;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  gridW: number;
}

const BUBBLE_HALF = 98;

function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => {
        const a = (i / 18) * Math.PI * 2 + Math.random() * 0.4;
        const d = 38 + Math.random() * 46;
        return {
          dx: Math.cos(a) * d,
          dy: Math.sin(a) * d - 34,
          rot: Math.random() * 540 - 270,
          color: ['#ee5d83', '#f6b93b', '#2fb58f', '#7c6cf0', '#3e8ef0'][i % 5],
          delay: Math.random() * 0.12,
        };
      }),
    [],
  );
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <span
          key={i}
          style={
            {
              '--dx': `${p.dx}px`,
              '--dy': `${p.dy}px`,
              '--rot': `${p.rot}deg`,
              background: p.color,
              animationDelay: `${p.delay}s`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/**
 * Camada sobre a grelha do calendário onde o personagem vive: posiciona-se na célula do dia
 * selecionado e desloca-se (com saltinhos) quando o dia muda.
 */
export function MascotLayer({ gridRef, targetKey, monthKey, mood, bubble, burst, onPoke, pending = 0 }: Props) {
  const [action, setAction] = useState<AxyAction | null>(null);
  const [chat, setChat] = useState<{ id: number; text: string } | null>(null);
  const lastInput = useRef(Date.now());
  const busy = useRef(false);
  const [box, setBox] = useState<Box | null>(null);
  const [traveling, setTraveling] = useState(false);
  const [lean, setLean] = useState(0);
  const [instant, setInstant] = useState(true);
  const [travelMs, setTravelMs] = useState(0);
  const [bubbleShown, setBubbleShown] = useState(false);
  const [poked, setPoked] = useState(false);
  const [popKey, setPopKey] = useState(0);
  const [confettiKey, setConfettiKey] = useState(0);
  const seenBurst = useRef(burst);
  const last = useRef<{ box: Box; monthKey: string } | null>(null);
  const travelTimer = useRef<number | undefined>(undefined);

  const measure = (): Box | null => {
    const grid = gridRef.current;
    const cell = grid?.querySelector<HTMLElement>(`[data-key="${targetKey}"]`);
    if (!grid || !cell) return null;
    return { x: cell.offsetLeft, y: cell.offsetTop, w: cell.offsetWidth, h: cell.offsetHeight, gridW: grid.clientWidth };
  };

  // deslocação quando o alvo (ou o mês) muda
  useLayoutEffect(() => {
    const next = measure();
    if (!next) return;
    const prev = last.current;
    window.clearTimeout(travelTimer.current);
    if (!prev || prev.monthKey !== monthKey) {
      setInstant(true);
      setTraveling(false);
      setPopKey((k) => k + 1);
    } else if (prev.box.x !== next.x || prev.box.y !== next.y) {
      const dist = Math.hypot(next.x - prev.box.x, next.y - prev.box.y);
      const ms = Math.round(Math.min(1250, 520 + dist * 1.05));
      setInstant(false);
      setTravelMs(ms);
      setTraveling(true);
      setLean(next.x >= prev.box.x ? 1 : -1);
      travelTimer.current = window.setTimeout(() => setTraveling(false), ms + 60);
    }
    last.current = { box: next, monthKey };
    setBox(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey, monthKey]);

  // reposicionar quando a janela muda de tamanho (sem animar)
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const ro = new ResizeObserver(() => {
      const next = measure();
      if (!next) return;
      setInstant(true);
      last.current = { box: next, monthKey };
      setBox(next);
    });
    ro.observe(grid);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey, monthKey]);

  useEffect(() => () => window.clearTimeout(travelTimer.current), []);

  // personalidade: de vez em quando faz uma travessura ou comenta o que o utilizador anda a fazer
  useEffect(() => {
    const bump = () => (lastInput.current = Date.now());
    window.addEventListener('mousemove', bump, { passive: true });
    window.addEventListener('keydown', bump);
    return () => {
      window.removeEventListener('mousemove', bump);
      window.removeEventListener('keydown', bump);
    };
  }, []);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const moodRef = useRef(mood);
  moodRef.current = mood;
  const travelRef = useRef(traveling);
  travelRef.current = traveling;
  useEffect(() => {
    let timer: number | undefined;
    let endTimer: number | undefined;
    let seq = 0;
    const schedule = () => {
      timer = window.setTimeout(run, 18_000 + Math.random() * 30_000);
    };
    const run = () => {
      const m = moodRef.current;
      if (travelRef.current || busy.current || m === 'sleeping' || m === 'sleepy' || document.hidden) return schedule();
      const now = new Date();
      const idleMs = Date.now() - lastInput.current;
      const needs = needsAt(now, idleMs);
      const name = pickAntic(needs, Math.random);
      seq += 1;
      busy.current = true;
      setAction({ name, key: seq });
      const text =
        Math.random() < 0.35
          ? pickComment({ now, todayPending: pendingRef.current, idleMs, needs }, Math.random)
          : anticLine(name, Math.random);
      if (text) setChat({ id: Date.now(), text });
      endTimer = window.setTimeout(() => {
        setAction(null);
        busy.current = false;
      }, ANTIC_MS[name] + 100);
      schedule();
    };
    schedule();
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(endTimer);
      busy.current = false;
    };
  }, []);

  // confetti só quando há uma nova celebração (não ao voltar a montar a vista)
  useEffect(() => {
    if (burst === seenBurst.current) return;
    seenBurst.current = burst;
    setConfettiKey(burst);
    setAction({ name: 'flip', key: Date.now() });
    const flipT = window.setTimeout(() => setAction(null), ANTIC_MS.flip + 100);
    const t = window.setTimeout(() => setConfettiKey(0), 1700);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(flipT);
    };
  }, [burst]);

  // balão de fala: aparece quando o personagem chega e desaparece sozinho
  useEffect(() => {
    if (traveling) {
      setBubbleShown(false);
      return;
    }
    setBubbleShown(true);
    const t = window.setTimeout(() => setBubbleShown(false), 4200);
    return () => window.clearTimeout(t);
  }, [bubble.id, traveling]);

  // comentário próprio (travessura/comentário) tem prioridade durante uns segundos
  useEffect(() => {
    if (!chat) return;
    setBubbleShown(true);
    const t = window.setTimeout(() => {
      setBubbleShown(false);
      setChat(null);
    }, 4600);
    return () => window.clearTimeout(t);
  }, [chat]);
  useEffect(() => setChat(null), [bubble.id]);

  if (!box) return null;

  const size = Math.max(40, Math.min(74, box.w * 0.8, box.h * 0.64));
  const height = size * 0.95;
  const left = box.x + box.w / 2 - size / 2;
  const top = box.y + box.h - height - 3;
  const center = left + size / 2;
  const shift = Math.max(0, BUBBLE_HALF - center) - Math.max(0, center + BUBBLE_HALF - box.gridW);
  const below = top < 64;

  const walkerStyle: CSSProperties = {
    width: size,
    height,
    transform: `translate(${left}px, ${top}px)`,
    transition: instant ? 'none' : `transform ${travelMs}ms cubic-bezier(0.45, 0.05, 0.25, 1)`,
  };

  const poke = () => {
    setPoked(true);
    window.setTimeout(() => setPoked(false), 520);
    onPoke();
  };

  return (
    <div className="mascot-layer" aria-live="polite">
      <div className="walker" style={walkerStyle}>
        <div className={`walker__lean ${traveling ? (lean > 0 ? 'is-right' : 'is-left') : ''}`}>
          <div key={popKey} className={`walker__pop ${popKey > 0 ? 'mx-pop' : ''}`}>
            <button
              className={`walker__btn ${traveling ? 'mx-hop' : ''} ${poked ? 'mx-poke' : ''}`}
              onClick={poke}
              aria-label="Falar com o Axy"
              tabIndex={-1}
            >
              <Mascot
                mood={traveling ? 'walking' : mood}
                size={Math.round(size * 1.15)}
                facing={traveling ? (lean >= 0 ? 'right' : 'left') : 'left'}
                action={traveling ? null : action}
              />
            </button>
          </div>
        </div>
        {confettiKey > 0 && !traveling && <Confetti key={confettiKey} />}
        {bubbleShown && (chat?.text || bubble.text) && (
          <div
            key={chat?.id ?? bubble.id}
            className={`bubble ${below ? 'bubble--below' : ''}`}
            style={{ '--shift': `${shift}px` } as CSSProperties}
          >
            {chat?.text ?? bubble.text}
          </div>
        )}
      </div>
    </div>
  );
}
