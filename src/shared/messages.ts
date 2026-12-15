import { categoryById } from './categories';
import {
  capitalize,
  computeFreeGaps,
  dayDiff,
  formatDayMonth,
  formatDuration,
  parseKey,
  MONTHS,
  sortAppointments,
  timeToMin,
} from './dates';
import type { Appointment } from './types';

export type Mood =
  | 'idle'
  | 'happy'
  | 'excited'
  | 'celebrating'
  | 'thinking'
  | 'surprised'
  | 'worried'
  | 'sleepy'
  | 'sleeping'
  | 'waving'
  | 'walking';

export interface Message {
  /** Texto completo, mostrado no painel do assistente. */
  text: string;
  /** Versão curta, mostrada no balão junto ao personagem no calendário. */
  short: string;
  mood: Mood;
}

const NUM = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez'];
export const numWord = (n: number): string => (n >= 0 && n <= 10 ? NUM[n] : String(n));
const plural = (n: number, s: string, p: string) => (n === 1 ? s : p);

export function joinList(parts: string[]): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}`;
}

export function greetingFor(hour: number): string {
  if (hour < 12) return 'Bom dia';
  if (hour < 20) return 'Boa tarde';
  return 'Boa noite';
}

/** "uma reunião às 09:00" ou "“Almoço” às 13:00" quando a categoria não tem forma própria. */
export function describeItem(a: Appointment): string {
  const what = categoryById(a.category)?.noun ?? `“${a.title}”`;
  return `${what} às ${a.start}`;
}

function onDay(items: Appointment[], dateKey: string): Appointment[] {
  return sortAppointments(items.filter((i) => i.date === dateKey));
}

/**
 * Boas-vindas ao novo dia (meia-noite). Ex.:
 * "Bom dia! Hoje é dia 1 de dezembro. Tens uma reunião às 09:00, uma consulta às 11:00 e uma tarefa às 16:00."
 */
export function buildNewDayText(dateKey: string, items: Appointment[]): string {
  const { d, m } = parseKey(dateKey);
  const head = `Bom dia! Hoje é dia ${d} de ${MONTHS[m - 1]}.`;
  const day = onDay(items, dateKey);
  if (day.length === 0) {
    return `${head} Hoje não tens compromissos agendados. Parece um bom dia para organizar algumas coisas!`;
  }
  const shown = day.slice(0, 4).map(describeItem);
  const rest = day.length - shown.length;
  const list = rest > 0 ? `${shown.join(', ')} e mais ${rest}` : joinList(shown);
  return `${head} Tens ${list}.`;
}

export function buildNewDayMessage(dateKey: string, items: Appointment[]): Message {
  const n = onDay(items, dateKey).length;
  return {
    text: buildNewDayText(dateKey, items),
    short: n === 0 ? 'Dia livre!' : `Bom dia! ${n} ${plural(n, 'compromisso', 'compromissos')}`,
    mood: 'waving',
  };
}

export interface DayContext {
  dateKey: string;
  todayKey: string;
  now: Date;
  items: Appointment[];
  /** Incluir saudação (início da aplicação / novo dia). */
  greet?: boolean;
}

function gapSentence(day: Appointment[], fromMin: number): string {
  const from = Math.max(fromMin, 8 * 60);
  const gaps = computeFreeGaps(day, from, 20 * 60, 180);
  if (!gaps.length) return '';
  const g = gaps.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a));
  const f = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return ` Tens uma folga grande entre as ${f(g.start)} e as ${f(g.end)}.`;
}

function todayMessage(ctx: DayContext, day: Appointment[]): Message {
  const { now, greet } = ctx;
  const hi = greet ? `${greetingFor(now.getHours())}! ` : '';
  const n = day.length;
  const done = day.filter((i) => i.done).length;
  const pending = n - done;
  const nowMin = now.getHours() * 60 + now.getMinutes();

  if (n === 0) {
    return {
      text: `${hi}Hoje não tens compromissos agendados. Parece um bom dia para organizar algumas coisas!`,
      short: 'Dia livre!',
      mood: 'happy',
    };
  }
  if (pending === 0) {
    return { text: 'Parabéns! Já concluíste todas as tarefas de hoje!', short: 'Tudo feito! 🎉', mood: 'celebrating' };
  }

  const next = day.find((i) => !i.done && timeToMin(i.end) > nowMin);
  const overdue = day.filter((i) => !i.done && timeToMin(i.end) <= nowMin).length;
  const nextBit = next
    ? timeToMin(next.start) <= nowMin
      ? ` “${next.title}” está a decorrer.`
      : ` O próximo é “${next.title}” às ${next.start}.`
    : '';

  let text: string;
  let mood: Mood;
  if (done === 0 && overdue === 0) {
    if (n <= 2) {
      text = `${hi}Hoje parece ser um dia mais tranquilo. Aproveita!${nextBit}`;
      mood = 'happy';
    } else if (n >= 5) {
      text = `${hi}Dia cheio! Tens ${numWord(n)} compromissos hoje. Vamos organizar o dia!${nextBit}`;
      mood = 'surprised';
    } else {
      text = `${hi}Hoje tens ${numWord(n)} compromissos. Vamos organizar o dia!${nextBit}`;
      mood = 'excited';
    }
  } else {
    const late =
      overdue > 0
        ? ` ${capitalize(numWord(overdue))} ${plural(overdue, 'já passou da hora', 'já passaram da hora')} sem estar ${plural(overdue, 'concluído', 'concluídos')}.`
        : '';
    text = `${hi}Já concluíste ${done} de ${n}.${late}${nextBit}`;
    mood = overdue > 0 ? 'worried' : 'happy';
  }
  text += gapSentence(day, nowMin);
  return { text, short: `${pending} por concluir`, mood };
}

function pastMessage(day: Appointment[]): Message {
  const n = day.length;
  const done = day.filter((i) => i.done).length;
  if (n === 0) return { text: 'Nesse dia não tinhas compromissos registados.', short: 'Sem registos', mood: 'idle' };
  if (done === n) {
    return {
      text: `Dia em cheio! Concluíste tudo o que tinhas planeado (${n} ${plural(n, 'compromisso', 'compromissos')}).`,
      short: 'Tudo concluído!',
      mood: 'celebrating',
    };
  }
  return {
    text: `Esse dia já passou: concluíste ${done} de ${n} ${plural(n, 'compromisso', 'compromissos')}.`,
    short: `${done}/${n} concluídos`,
    mood: 'thinking',
  };
}

function futureMessage(ctx: DayContext, day: Appointment[]): Message {
  const diff = dayDiff(ctx.todayKey, ctx.dateKey);
  const when = diff === 1 ? 'Amanhã' : `A ${formatDayMonth(ctx.dateKey)}`;
  const n = day.length;
  if (n === 0) {
    return {
      text: `${when} não tens nada agendado. Boa altura para planear alguma coisa!`,
      short: 'Dia livre',
      mood: 'happy',
    };
  }
  const first = day[0];
  const busy = n >= 5 ? ' Vai ser um dia cheio!' : '';
  return {
    text: `${when} tens ${numWord(n)} ${plural(n, 'compromisso', 'compromissos')}. O primeiro é “${first.title}” às ${first.start}.${busy}${gapSentence(day, 0)}`,
    short: `${n} ${plural(n, 'compromisso', 'compromissos')}`,
    mood: n >= 5 ? 'surprised' : n >= 3 ? 'excited' : 'happy',
  };
}

/** Mensagem contextual para o dia selecionado (passado, hoje ou futuro). */
export function buildDayMessage(ctx: DayContext): Message {
  const day = onDay(ctx.items, ctx.dateKey);
  const diff = dayDiff(ctx.todayKey, ctx.dateKey);
  if (diff === 0) return todayMessage(ctx, day);
  if (diff < 0) return pastMessage(day);
  return futureMessage(ctx, day);
}

export const SLEEP_MESSAGE: Message = {
  text: 'Zzz… Já é tarde e estou a descansar. Toca em mim se precisares de alguma coisa.',
  short: 'Zzz…',
  mood: 'sleeping',
};

export const NIGHT_WAKE_MESSAGE: Message = {
  text: 'Hmm? Ainda é de noite… mas já que estou acordado, vamos ver como está o dia!',
  short: 'Hmm? Estou acordado!',
  mood: 'surprised',
};

/** Texto da notificação de lembrete. `minutesLeft` é o tempo que realmente falta. */
export function reminderMessage(a: Appointment, minutesLeft: number): { title: string; body: string } {
  const what = categoryById(a.category)?.noun ?? `“${a.title}”`;
  const place = a.location ? ` Local: ${a.location}.` : '';
  const title = `${a.title} · ${a.start}`;
  if (minutesLeft <= 1) {
    return { title, body: `${capitalize(what)} começa agora, às ${a.start}. Está na hora!${place}` };
  }
  return {
    title,
    body: `Daqui a ${formatDuration(minutesLeft)} tens ${what}. Está na hora de te preparares!${place}`,
  };
}

export type ReactionKind = 'saved' | 'deleted' | 'done' | 'undone' | 'allDone';

export function reactionMessage(kind: ReactionKind, title?: string): Message {
  switch (kind) {
    case 'allDone':
      return { text: 'Parabéns! Já concluíste todas as tarefas de hoje!', short: 'Tudo feito! 🎉', mood: 'celebrating' };
    case 'saved':
      return { text: 'Guardado! Já tenho isto apontado na tua agenda.', short: 'Guardado!', mood: 'happy' };
    case 'deleted':
      return { text: 'Removido. Agenda um pouco mais leve!', short: 'Removido', mood: 'idle' };
    case 'done':
      return { text: `Boa! “${title ?? 'Tarefa'}” concluído.`, short: 'Boa! ✓', mood: 'celebrating' };
    case 'undone':
      return { text: `Ok, “${title ?? 'Tarefa'}” volta a ficar por fazer.`, short: 'Reaberto', mood: 'thinking' };
  }
}
