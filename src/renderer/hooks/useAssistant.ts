import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isNightHour } from '../../shared/config';
import {
  buildDayMessage,
  buildNewDayMessage,
  NIGHT_WAKE_MESSAGE,
  reactionMessage,
  SLEEP_MESSAGE,
} from '../../shared/messages';
import type { Message, ReactionKind } from '../../shared/messages';
import type { Appointment } from '../../shared/types';

interface Params {
  selectedDate: string;
  todayKey: string;
  now: Date;
  items: Appointment[];
}

export interface AssistantState {
  message: Message;
  /** Muda sempre que o personagem deve "dizer" algo novo junto ao calendário. */
  bubble: { id: number; text: string };
  /** Muda sempre que há uma celebração (confetti). */
  burst: number;
  sleeping: boolean;
  react: (kind: ReactionKind, title?: string) => void;
  welcomeNewDay: (dateKey: string) => void;
  poke: () => void;
}

/**
 * Cérebro do assistente: decide a mensagem e a expressão do personagem a partir do dia
 * selecionado, das tarefas e da hora. Reações temporárias (guardar, concluir) sobrepõem-se
 * à mensagem base durante alguns segundos.
 */
export function useAssistant({ selectedDate, todayKey, now, items }: Params): AssistantState {
  const [override, setOverride] = useState<Message | null>(null);
  const [greetUntil, setGreetUntil] = useState<number>(() => Date.now() + 45_000);
  const [awakeUntil, setAwakeUntil] = useState(0);
  const [welcome, setWelcome] = useState<{ date: string; until: number } | null>(null);
  const [bubbleId, setBubbleId] = useState(1);
  const [burst, setBurst] = useState(0);
  const timer = useRef<number | undefined>(undefined);

  const realNow = Date.now();
  const night = isNightHour(now.getHours());
  const sleeping = night && selectedDate === todayKey && realNow >= awakeUntil && !override && !welcome;

  const base = useMemo<Message>(() => {
    if (welcome && welcome.date === selectedDate && realNow < welcome.until) {
      return buildNewDayMessage(selectedDate, items);
    }
    if (sleeping) return SLEEP_MESSAGE;
    return buildDayMessage({ dateKey: selectedDate, todayKey, now, items, greet: realNow < greetUntil });
    // `realNow` muda a cada render; as dependências abaixo cobrem tudo o que importa
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, todayKey, now, items, sleeping, welcome, greetUntil]);

  const message = override ?? base;

  // novo balão quando o dia selecionado muda
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    setBubbleId((n) => n + 1);
  }, [selectedDate]);

  const showOverride = useCallback((m: Message, ms = 3800) => {
    window.clearTimeout(timer.current);
    setOverride(m);
    setBubbleId((n) => n + 1);
    if (m.mood === 'celebrating') setBurst((n) => n + 1);
    timer.current = window.setTimeout(() => setOverride(null), ms);
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const react = useCallback(
    (kind: ReactionKind, title?: string) => {
      showOverride(reactionMessage(kind, title), kind === 'allDone' ? 6000 : 3800);
    },
    [showOverride],
  );

  const welcomeNewDay = useCallback((dateKey: string) => {
    setWelcome({ date: dateKey, until: Date.now() + 60_000 });
    setGreetUntil(Date.now() + 60_000);
    setAwakeUntil(Date.now() + 60_000);
    setOverride(null);
    setBubbleId((n) => n + 1);
  }, []);

  const poke = useCallback(() => {
    if (sleeping) {
      setAwakeUntil(Date.now() + 30_000);
      showOverride(NIGHT_WAKE_MESSAGE, 4200);
    } else {
      showOverride({ ...buildDayMessage({ dateKey: selectedDate, todayKey, now, items }), mood: 'waving' }, 4200);
    }
  }, [sleeping, showOverride, selectedDate, todayKey, now, items]);

  // o estado "welcome" expira sozinho
  useEffect(() => {
    if (!welcome) return;
    const t = window.setTimeout(() => setWelcome(null), Math.max(0, welcome.until - Date.now()) + 50);
    return () => window.clearTimeout(t);
  }, [welcome]);

  return {
    message,
    bubble: { id: bubbleId, text: message.short },
    burst,
    sleeping,
    react,
    welcomeNewDay,
    poke,
  };
}
