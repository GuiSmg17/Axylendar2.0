import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { isNightHour } from '../shared/config';
import { formatDayMonth, formatDuration, nextUpcoming, startDateTime, toKey } from '../shared/dates';
import type { Mood } from '../shared/messages';
import { getApi } from './api';
import { ANTIC_MS, anticLine, needsAt, pace, pickAntic, pickComment, restMs, urgencyFor } from '../shared/personality';
import type { Season } from '../shared/personality';
import type { PetCommand } from '../shared/ipc';
import { Mascot } from './components/mascot/Mascot';
import type { AxyAction } from './components/mascot/Mascot';
import { getSystemIdleS, startCursorBus } from './cursorBus';
import { useAppointments } from './hooks/useData';
import './styles/pet.css';

/**
 * O Axy no ambiente de trabalho: passeia por cima da barra de tarefas, dorme deitado
 * à noite, acena, pensa e avisa dos compromissos. Corre numa janela transparente própria
 * (ver main/windows.ts → setMascotWindowVisible).
 */
const PET = 52;
const SPEED = 34; // px por segundo
const MARGIN = 8;
/**
 * Ajuste fino da altura: valores positivos baixam o Axy (os pés ficam mais perto da barra),
 * negativos sobem-no. Em píxeis.
 */
const FOOT_OFFSET = 4;

type Act = 'idle' | 'walk' | 'sleep' | 'wave' | 'alert' | 'think' | 'cheer';

interface View {
  x: number;
  facing: 'left' | 'right';
  act: Act;
  walkMs: number;
  bubble: { id: number; text: string } | null;
  action: AxyAction | null;
  /** Fora do ecrã durante uma ou duas horas. */
  away: boolean;
  /** A espreitar pelo lado do ecrã (só a cabeça à vista). */
  peek: 'left' | 'right' | null;
}

const MOOD: Record<Act, Mood> = {
  idle: 'happy',
  walk: 'walking',
  sleep: 'sleeping',
  wave: 'waving',
  alert: 'excited',
  think: 'thinking',
  cheer: 'celebrating',
};

const CONFETTI = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2;
  const d = 22 + (i % 4) * 7;
  return { dx: Math.cos(a) * d, dy: Math.sin(a) * d - 16, r: i * 47, color: ['#ee5d83', '#f6b93b', '#2fb58f', '#7c6cf0', '#3e8ef0'][i % 5], d: (i % 5) * 0.03 };
});

export function DesktopPet() {
  const { items } = useAppointments();
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const [view, setView] = useState<View>(() => ({
    x: Math.round(window.innerWidth * 0.62),
    facing: 'left',
    act: 'idle',
    walkMs: 0,
    bubble: null,
    action: null,
    away: false,
    peek: null,
  }));
  const viewRef = useRef(view);
  viewRef.current = view;

  // barra de tarefas que se esconde: o Axy sobe para cima dela quando aparece e "cai um degrau" quando desaparece
  const [tb, setTb] = useState<{ lift: number; move: 'up' | 'down' | null; n: number }>({ lift: 0, move: null, n: 0 });
  const tbTimer = useRef<number | undefined>(undefined);
  useEffect(
    () =>
      getApi().on.taskbar((p) => {
        const lift = p.autoHide && p.shown ? p.height : 0;
        setTb((cur) => {
          if (cur.lift === lift) return cur;
          return { lift, move: lift > cur.lift ? 'up' : 'down', n: cur.n + 1 };
        });
        window.clearTimeout(tbTimer.current);
        tbTimer.current = window.setTimeout(() => setTb((cur) => ({ ...cur, move: null })), 900);
      }),
    [],
  );

  const [hover, setHover] = useState(false);
  const [urgency, setUrgency] = useState<0 | 1 | 2 | 3>(0);
  const [forcedUrg, setForcedUrg] = useState<0 | 1 | 2 | 3 | null>(null);
  const [seasonOverride, setSeasonOverride] = useState<Season | null>(null);
  const urgEff = forcedUrg ?? urgency;
  const urgencyRef = useRef<0 | 1 | 2 | 3>(0);
  urgencyRef.current = urgEff;
  const [party, setParty] = useState(false);
  const [confetti, setConfetti] = useState(0);
  const clicks = useRef<number[]>([]);
  const nextAbsenceAt = useRef(Date.now() + (90 + Math.random() * 210) * 60_000);
  const awayUntil = useRef(0);
  const timers = useRef<number[]>([]);
  const after = (ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  const timer = useRef<number | undefined>(undefined);
  const bubbleTimer = useRef<number | undefined>(undefined);
  const holdUntil = useRef(0); // ocupado (aviso, conversa): não decide nada novo
  const awakeUntil = useRef(0); // acordado à força durante a noite
  const napUntil = useRef(0); // soneca de dia
  const bubbleSeq = useRef(0);
  const anticSeq = useRef(0);
  const petRef = useRef<HTMLButtonElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);

  const patch = useCallback((p: Partial<View>) => setView((v) => ({ ...v, ...p })), []);

  const say = useCallback((text: string, ms = 6500) => {
    window.clearTimeout(bubbleTimer.current);
    const id = ++bubbleSeq.current;
    setView((v) => ({ ...v, bubble: { id, text } }));
    bubbleTimer.current = window.setTimeout(() => setView((v) => ({ ...v, bubble: null })), ms);
  }, []);

  // compromisso a aproximar-se: despacha-se, entra em pânico, leva um cronómetro às costas
  useEffect(() => {
    const calc = () => {
      const now = new Date();
      const n = nextUpcoming(itemsRef.current, now);
      const mins = n && n.date === toKey(now) ? Math.round((startDateTime(n).getTime() - now.getTime()) / 60000) : null;
      setUrgency(urgencyFor(mins));
    };
    calc();
    const id = window.setInterval(calc, 10_000);
    return () => window.clearInterval(id);
  }, [items]);

  /** Pára no sítio onde está (a meio de uma caminhada). */
  const freeze = useCallback(() => {
    patch({ action: null });
    const r = petRef.current?.getBoundingClientRect();
    if (r && viewRef.current.act === 'walk') patch({ x: Math.round(r.left), walkMs: 0 });
  }, [patch]);

  const nextText = useCallback((): string => {
    const now = new Date();
    const n = nextUpcoming(itemsRef.current, now);
    if (!n) return 'Não tens mais compromissos por agora. Aproveita para descansar!';
    const mins = Math.round((startDateTime(n).getTime() - now.getTime()) / 60000);
    if (n.date === toKey(now)) {
      if (mins <= 0) return `“${n.title}” está a decorrer agora (até às ${n.end}).`;
      return `Próximo: “${n.title}” às ${n.start}, daqui a ${formatDuration(mins)}.`;
    }
    return `Próximo: “${n.title}”, ${formatDayMonth(n.date)} às ${n.start}.`;
  }, []);

  // ---------------------------------------------------------------- aparecer / desaparecer / espreitar
  const offX = (side: 'left' | 'right') => (side === 'left' ? -PET - 24 : window.innerWidth + 24);

  /** Entra no ecrã a andar, vindo do lado indicado. */
  const walkIn = (side: 'left' | 'right') => {
    const inward = side === 'left' ? 'right' : 'left';
    patch({ away: false, peek: null, act: 'idle', facing: inward, x: offX(side), walkMs: 0, action: null });
    after(90, () => {
      const maxX = Math.max(MARGIN + 40, window.innerWidth - PET - MARGIN);
      const target = side === 'left' ? MARGIN + 60 + Math.random() * 260 : maxX - 60 - Math.random() * 260;
      const ms = Math.abs(target - offX(side)) / SPEED * 1000;
      patch({ act: 'walk', x: Math.round(target), walkMs: ms });
      holdUntil.current = Date.now() + ms + 300;
      later(ms + 350);
    });
  };

  /** Vai-se embora durante uma ou duas horas (só de dia). */
  const goAway = () => {
    const side: 'left' | 'right' = Math.random() < 0.5 ? 'left' : 'right';
    const ms = Math.max(800, (Math.abs(viewRef.current.x - offX(side)) / SPEED) * 1000);
    patch({ act: 'walk', facing: side, x: offX(side), walkMs: ms, bubble: null });
    say('Vou dar uma volta… já volto!', 3500);
    const now = new Date();
    const cap = new Date(now);
    cap.setHours(19, 30, 0, 0);
    const wanted = Date.now() + (60 + Math.random() * 60) * 60_000;
    awayUntil.current = Math.max(Date.now() + 20 * 60_000, Math.min(wanted, cap.getTime()));
    holdUntil.current = Date.now() + ms + 200;
    after(ms + 100, () => patch({ away: true, walkMs: 0 }));
    later(ms + 400);
  };

  const comeBack = (immediate = false) => {
    nextAbsenceAt.current = Date.now() + (5 + Math.random() * 4) * 3_600_000;
    awayUntil.current = 0;
    if (immediate) {
      patch({ away: false, act: 'idle', walkMs: 0, x: Math.round(window.innerWidth * 0.5) });
      return;
    }
    walkIn(Math.random() < 0.5 ? 'left' : 'right');
    after(700, () => say('Voltei! Perdi alguma coisa?', 3500));
  };

  /** Espreita pelo lado de fora do ecrã: só se vê a cabeça. */
  const edgePeek = () => {
    const side: 'left' | 'right' = Math.random() < 0.5 ? 'left' : 'right';
    const walkMs = Math.max(800, (Math.abs(viewRef.current.x - offX(side)) / SPEED) * 1000);
    patch({ act: 'walk', facing: side, x: offX(side), walkMs });
    const peekX = side === 'left' ? -PET * 0.55 : window.innerWidth - PET * 0.45;
    holdUntil.current = Date.now() + walkMs + 6500;
    after(walkMs + 80, () => patch({ peek: side, act: 'idle', walkMs: 0 }));
    after(walkMs + 200, () => patch({ walkMs: 600, x: peekX }));
    if (Math.random() < 0.4) after(walkMs + 900, () => say('Cucu!', 2000));
    after(walkMs + 3800, () => patch({ walkMs: 600, x: offX(side) }));
    after(walkMs + 4500, () => walkIn(side));
  };

  // ---------------------------------------------------------------- comportamento
  const decideRef = useRef<() => void>(() => undefined);
  const later = (ms: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => decideRef.current(), ms);
  };

  decideRef.current = () => {
    const t = Date.now();
    const v = viewRef.current;
    const now = new Date();

    if (t < holdUntil.current) return later(holdUntil.current - t + 50);

    if (v.away) {
      const nightNow = isNightHour(now.getHours());
      if (t >= awayUntil.current || nightNow) {
        comeBack();
        return;
      }
      return later(Math.min(30_000, awayUntil.current - t + 50));
    }

    const night = isNightHour(now.getHours()) && t >= awakeUntil.current;
    if (night) {
      if (v.act !== 'sleep') patch({ act: 'sleep', walkMs: 0 });
      return later(8000);
    }
    if (v.act === 'sleep') {
      if (napUntil.current > t) return later(napUntil.current - t + 50);
      // acordar
      napUntil.current = 0;
      holdUntil.current = t + 4500;
      patch({ act: 'wave', walkMs: 0 });
      say(`${now.getHours() < 12 ? 'Bom dia!' : 'Já acordei!'} ${nextText()}`, 5000);
      return later(4600);
    }

    // humores próprios: energia/fome/sono mudam ao longo do dia e com a inactividade
    const needs = needsAt(now, getSystemIdleS() * 1000);
    const urg = urgencyRef.current;
    const r0 = Math.random();
    // compromisso a aproximar-se: nada de brincadeiras, anda de um lado para o outro
    if (urg >= 1) {
      const maxXu = Math.max(MARGIN, window.innerWidth - PET - MARGIN);
      if (r0 < 0.75) {
        let target = v.x;
        for (let i = 0; i < 6 && Math.abs(target - v.x) < 120; i++) target = MARGIN + Math.random() * (maxXu - MARGIN);
        const ms = Math.max(600, (Math.abs(target - v.x) / (SPEED * 1.9)) * 1000);
        patch({ act: 'walk', facing: target > v.x ? 'right' : 'left', x: Math.round(target), walkMs: ms });
        return later(ms + 150);
      }
      patch({ act: 'idle', walkMs: 0 });
      return later(900);
    }
    // de vez em quando desaparece durante uma ou duas horas
    if (t >= nextAbsenceAt.current) {
      const n = nextUpcoming(itemsRef.current, now);
      const mins = n ? (startDateTime(n).getTime() - t) / 60000 : Infinity;
      if (now.getHours() >= 9 && now.getHours() < 18 && mins > 90) return goAway();
      nextAbsenceAt.current = t + 30 * 60_000;
    }
    const r = r0;
    const maxX = Math.max(MARGIN, window.innerWidth - PET - MARGIN);
    if (r < 0.2) {
      const name = pickAntic(needs, Math.random);
      if (name === 'peek') return edgePeek();
      anticSeq.current += 1;
      patch({ act: 'idle', walkMs: 0, action: { name, key: anticSeq.current } });
      const line = anticLine(name, Math.random);
      if (line) say(line, 4200);
      const ms = ANTIC_MS[name] + 300;
      window.setTimeout(() => patch({ action: null }), ms);
      return later(ms + 200);
    }
    if (r < 0.28) {
      const c = pickComment({ now, todayPending: itemsRef.current.filter((a) => a.date === toKey(now) && !a.done).length, idleMs: getSystemIdleS() * 1000, needs }, Math.random);
      if (c) {
        patch({ act: 'wave', walkMs: 0 });
        say(c, 6000);
        return later(5200);
      }
    }
    if (r < 0.58) {
      let target = v.x;
      for (let i = 0; i < 6 && Math.abs(target - v.x) < 180; i++) target = MARGIN + Math.random() * (maxX - MARGIN);
      const ms = Math.max(800, (Math.abs(target - v.x) / (SPEED * pace(needs))) * 1000);
      patch({ act: 'walk', facing: target > v.x ? 'right' : 'left', x: Math.round(target), walkMs: ms });
      return later(ms + 250);
    }
    if (r < 0.62) {
      patch({ act: 'wave', walkMs: 0 });
      return later(2600);
    }
    if (r < 0.72) {
      patch({ act: 'think', walkMs: 0 });
      return later(3600);
    }
    patch({ act: 'idle', walkMs: 0 });
    later(restMs(needs, Math.random));
  };

  useEffect(() => {
    startCursorBus();
    later(900);
    return () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(bubbleTimer.current);
      timers.current.forEach((id) => window.clearTimeout(id));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // avisos de compromissos e boas-vindas ao novo dia
  useEffect(
    () =>
      getApi().on.notification((n) => {
        if (n.kind === 'info') return;
        if (viewRef.current.away) comeBack(true);
        freeze();
        patch({ peek: null });
        const ms = n.kind === 'reminder' ? 14_000 : 9_000;
        holdUntil.current = Date.now() + ms;
        awakeUntil.current = Date.now() + ms + 30_000;
        napUntil.current = 0;
        patch({ act: n.kind === 'reminder' ? 'alert' : 'wave', walkMs: 0 });
        say(n.kind === 'reminder' ? `${n.title} — ${n.body}` : n.body, ms);
        later(ms + 100);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [freeze, patch, say],
  );

  const celebrate = (pick: number) => {
    freeze();
    const t = Date.now();
    holdUntil.current = t + 4200;
    patch({ act: 'cheer', walkMs: 0 });
    if (pick === 0) {
      anticSeq.current += 1;
      patch({ action: { name: 'flip', key: anticSeq.current } });
      after(ANTIC_MS.flip + 100, () => patch({ action: null }));
    } else if (pick === 1) {
      setConfetti((k) => k + 1);
      after(2000, () => setConfetti(0));
    } else {
      setParty(true);
      after(9000, () => setParty(false));
    }
    say(['Boa! Mais uma tarefa feita!', 'Isso mesmo! Parabéns!', 'Uma a menos!'][Math.floor(Math.random() * 3)], 3500);
    later(4300);
  };

  // comandos de teste (Definições → Laboratório do Axy)
  const commandRef = useRef<(c: PetCommand) => void>(() => undefined);
  commandRef.current = (c) => {
    const v = viewRef.current;
    if (c.kind === 'return') {
      if (v.away) comeBack();
      return;
    }
    if (c.kind === 'season') return setSeasonOverride(c.season === 'auto' ? null : c.season);
    if (c.kind === 'urgency') {
      setForcedUrg(c.level);
      after(45_000, () => setForcedUrg(null));
      holdUntil.current = 0;
      later(300);
      return;
    }
    if (v.away) comeBack(true);
    patch({ peek: null });
    holdUntil.current = 0;
    if (c.kind === 'antic') {
      freeze();
      anticSeq.current += 1;
      const ms = ANTIC_MS[c.name];
      holdUntil.current = Date.now() + ms + 300;
      patch({ act: 'idle', walkMs: 0, action: { name: c.name, key: anticSeq.current } });
      after(ms + 150, () => patch({ action: null }));
      later(ms + 500);
    } else if (c.kind === 'peek') edgePeek();
    else if (c.kind === 'away') {
      goAway();
      awayUntil.current = Date.now() + 25_000;
    } else if (c.kind === 'sleep') {
      freeze();
      napUntil.current = Date.now() + 14_000;
      patch({ act: 'sleep', walkMs: 0 });
      later(14_100);
    } else if (c.kind === 'celebrate') celebrate(c.how === 'flip' ? 0 : c.how === 'confetti' ? 1 : 2);
  };
  useEffect(() => getApi().on.petCommand((c) => commandRef.current(c)), []);

  // tarefa marcada como feita: salto mortal, confetes minúsculos ou chapéu de festa
  const prevDone = useRef<Map<string, boolean> | null>(null);
  useEffect(() => {
    const prev = prevDone.current;
    const next = new Map(items.map((a) => [a.id, a.done] as const));
    prevDone.current = next;
    if (!prev) return;
    const finished = items.some((a) => a.done && prev.get(a.id) === false);
    const v = viewRef.current;
    if (!finished || v.away || v.peek || v.act === 'sleep') return;
    celebrate(Math.floor(Math.random() * 3));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  // ---------------------------------------------------------------- interação
  const poke = () => {
    const t = Date.now();
    clicks.current = [...clicks.current.filter((c) => t - c < 2300), t];
    if (clicks.current.length >= 4 && !viewRef.current.action) {
      // demasiados cliques seguidos: fica tonto ou finge que desmaia
      clicks.current = [];
      freeze();
      const name = Math.random() < 0.5 ? 'dizzy' : 'faint';
      anticSeq.current += 1;
      holdUntil.current = t + ANTIC_MS[name] + 500;
      patch({ act: 'idle', walkMs: 0, action: { name, key: anticSeq.current } });
      say(name === 'dizzy' ? 'Uuuh… está tudo a andar à roda!' : 'Adeus, mundo cruel…', 3800);
      after(ANTIC_MS[name] + 200, () => patch({ action: null }));
      later(ANTIC_MS[name] + 600);
      return;
    }
    freeze();
    const sleeping = viewRef.current.act === 'sleep';
    holdUntil.current = t + 7000;
    napUntil.current = 0;
    if (sleeping || isNightHour(new Date().getHours())) {
      awakeUntil.current = t + 40_000;
      patch({ act: 'alert', walkMs: 0 });
      say(`Hmm? Estava a dormir… ${nextText()}`, 6500);
    } else {
      patch({ act: 'wave', walkMs: 0 });
      say(nextText(), 6500);
    }
    later(7100);
  };

  // a janela deixa passar os cliques, excepto quando o rato está sobre o Axy ou o balão
  useEffect(() => {
    let inside = false;
    const onMove = (e: MouseEvent) => {
      const hit = [petRef.current, bubbleRef.current].some((el) => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        return e.clientX >= r.left - 4 && e.clientX <= r.right + 4 && e.clientY >= r.top - 4 && e.clientY <= r.bottom + 4;
      });
      const overPet = petRef.current ? (() => {
        const r = petRef.current.getBoundingClientRect();
        return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      })() : false;
      setHover((h) => (h === overPet ? h : overPet));
      if (hit !== inside) {
        inside = hit;
        void getApi().mascotWindow.setInteractive(hit);
      }
    };
    document.addEventListener('mousemove', onMove);
    return () => document.removeEventListener('mousemove', onMove);
  }, []);

  const center = view.x + PET / 2;
  const half = 112;
  const shift = Math.max(0, half + 6 - center) - Math.max(0, center + half + 6 - window.innerWidth);

  if (view.away) return <div className="pet-stage" />;

  return (
    <div className="pet-stage">
      <div
        className={`pet ${tb.move ? `tb-${tb.move}` : ''}`}
        style={
          {
            left: view.x,
            bottom: tb.lift - FOOT_OFFSET,
            transition: `${view.walkMs ? `left ${view.walkMs}ms linear, ` : ''}bottom ${tb.move === 'down' ? '0.3s cubic-bezier(0.55, 0, 1, 0.6)' : '0.42s cubic-bezier(0.2, 0.8, 0.3, 1)'}`,
          } as CSSProperties
        }
      >
        {view.bubble && !view.peek && (
          <div
            ref={bubbleRef}
            key={view.bubble.id}
            className="pet-bubble"
            style={{ '--shift': `${shift}px` } as CSSProperties}
            onClick={() => void getApi().app.openMain()}
          >
            {view.bubble.text}
          </div>
        )}
        <button
          ref={petRef}
          className={`pet-btn act-${view.act}`}
          onClick={poke}
          onDoubleClick={() => void getApi().app.openMain()}
          onContextMenu={(e) => {
            e.preventDefault();
            void getApi().mascotWindow.contextMenu();
          }}
          aria-label="Axy"
        >
          <span className={`pet-rot ${view.peek ? `peek-${view.peek}` : ''}`}>
          <Mascot
            mood={tb.move === 'up' ? 'excited' : tb.move === 'down' ? 'surprised' : MOOD[view.act]}
            size={PET}
            pose={view.act === 'sleep' ? 'bed' : 'stand'}
            facing={view.facing === 'right' ? 'right' : 'left'}
            action={view.action}
            urgency={urgEff}
            season={seasonOverride ?? undefined}
            hover={hover && !view.peek}
            party={party}
          />
          </span>
        </button>
        {confetti > 0 && (
          <div className="pet-confetti" key={confetti} aria-hidden="true">
            {CONFETTI.map((c, i) => (
              <span key={i} style={{ '--dx': `${c.dx}px`, '--dy': `${c.dy}px`, '--r': `${c.r}deg`, background: c.color, animationDelay: `${c.d}s` } as CSSProperties} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
