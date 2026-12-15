import type { Appointment } from './types';

export const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** Semana a começar à segunda-feira (convenção em Portugal). */
export const WEEKDAYS_SHORT = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
export const WEEKDAYS_LONG = [
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
  'domingo',
];

const pad = (n: number) => String(n).padStart(2, '0');

export function capitalize(s: string): string {
  return s.length ? s[0].toUpperCase() + s.slice(1) : s;
}

/** Chave de dia (YYYY-MM-DD) na hora local. Nunca usar toISOString() para isto. */
export function toKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseKey(key: string): { y: number; m: number; d: number } {
  const [y, m, d] = key.split('-').map(Number);
  return { y, m, d };
}

export function fromKey(key: string): Date {
  const { y, m, d } = parseKey(key);
  return new Date(y, m - 1, d);
}

export function isValidKey(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const { y, m, d } = parseKey(s);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function addDays(key: string, n: number): string {
  const { y, m, d } = parseKey(key);
  return toKey(new Date(y, m - 1, d + n));
}

/** Diferença em dias de calendário (b - a), imune a mudanças de hora. */
export function dayDiff(a: string, b: string): number {
  const pa = parseKey(a);
  const pb = parseKey(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86_400_000);
}

/** Soma meses mantendo o dia, limitado ao último dia do mês de destino. */
export function addMonths(key: string, n: number): string {
  const { y, m, d } = parseKey(key);
  const target = new Date(y, m - 1 + n, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return toKey(new Date(target.getFullYear(), target.getMonth(), Math.min(d, last)));
}

export function monthKeyOf(dateKey: string): string {
  return dateKey.slice(0, 7);
}

/** Índice do dia da semana com segunda = 0. */
export function weekdayIndex(key: string): number {
  return (fromKey(key).getDay() + 6) % 7;
}

/** 42 dias (6 semanas) a começar na segunda-feira que antecede o dia 1. */
export function monthGrid(year: number, month0: number): string[] {
  const first = new Date(year, month0, 1);
  const offset = (first.getDay() + 6) % 7;
  const keys: string[] = [];
  for (let i = 0; i < 42; i++) keys.push(toKey(new Date(year, month0, 1 - offset + i)));
  return keys;
}

export function isValidTime(s: unknown): s is string {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

export function timeToMin(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

export function minToTime(min: number): string {
  const c = Math.max(0, Math.min(23 * 60 + 59, Math.round(min)));
  return `${pad(Math.floor(c / 60))}:${pad(c % 60)}`;
}

export function startDateTime(a: Pick<Appointment, 'date' | 'start'>): Date {
  const { y, m, d } = parseKey(a.date);
  const [h, mi] = a.start.split(':').map(Number);
  return new Date(y, m - 1, d, h, mi, 0, 0);
}

export function endDateTime(a: Pick<Appointment, 'date' | 'end'>): Date {
  const { y, m, d } = parseKey(a.date);
  const [h, mi] = a.end.split(':').map(Number);
  return new Date(y, m - 1, d, h, mi, 0, 0);
}

export function sortAppointments<T extends Pick<Appointment, 'date' | 'start' | 'end' | 'title'>>(
  items: T[],
): T[] {
  return [...items].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.start.localeCompare(b.start) ||
      a.end.localeCompare(b.end) ||
      a.title.localeCompare(b.title, 'pt'),
  );
}

export function formatDayMonth(key: string): string {
  const { m, d } = parseKey(key);
  return `${d} de ${MONTHS[m - 1]}`;
}

export function formatLongDate(key: string): string {
  return `${WEEKDAYS_LONG[weekdayIndex(key)]}, ${formatDayMonth(key)}`;
}

export function relativeDayLabel(key: string, todayKey: string): string {
  const diff = dayDiff(todayKey, key);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Amanhã';
  if (diff === -1) return 'Ontem';
  if (diff > 1) return `Daqui a ${diff} dias`;
  return `Há ${-diff} dias`;
}

export type LoadLevel = 'free' | 'light' | 'busy' | 'packed';

export function loadLevel(count: number): LoadLevel {
  if (count <= 0) return 'free';
  if (count <= 2) return 'light';
  if (count <= 4) return 'busy';
  return 'packed';
}

export function formatDuration(min: number): string {
  const unit = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;
  if (min < 60) return unit(min, 'minuto', 'minutos');
  if (min % 1440 === 0) return unit(min / 1440, 'dia', 'dias');
  if (min % 60 === 0) return unit(min / 60, 'hora', 'horas');
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${unit(h, 'hora', 'horas')} e ${unit(m, 'minuto', 'minutos')}`;
}

export interface Gap {
  start: number;
  end: number;
}

/** Intervalos livres (em minutos desde as 00:00) dentro de [from, to] com pelo menos `minGap` minutos. */
export function computeFreeGaps(
  items: Pick<Appointment, 'start' | 'end'>[],
  from: number,
  to: number,
  minGap = 60,
): Gap[] {
  const busy = items
    .map((i) => ({ s: Math.max(from, timeToMin(i.start)), e: Math.min(to, timeToMin(i.end)) }))
    .filter((b) => b.e > b.s)
    .sort((a, b) => a.s - b.s);
  const gaps: Gap[] = [];
  let cursor = from;
  for (const b of busy) {
    if (b.s - cursor >= minGap) gaps.push({ start: cursor, end: b.s });
    cursor = Math.max(cursor, b.e);
  }
  if (to - cursor >= minGap) gaps.push({ start: cursor, end: to });
  return gaps;
}

/** Atribui colunas a compromissos que se sobrepõem, para a linha temporal. */
export function layoutLanes(
  items: Pick<Appointment, 'id' | 'start' | 'end'>[],
): Map<string, { lane: number; lanes: number }> {
  const sorted = [...items].sort(
    (a, b) => timeToMin(a.start) - timeToMin(b.start) || timeToMin(a.end) - timeToMin(b.end),
  );
  const result = new Map<string, { lane: number; lanes: number }>();
  let cluster: string[] = [];
  let clusterEnd = -1;
  let laneEnds: number[] = [];

  const flush = () => {
    for (const id of cluster) result.get(id)!.lanes = laneEnds.length;
    cluster = [];
    laneEnds = [];
    clusterEnd = -1;
  };

  for (const a of sorted) {
    const s = timeToMin(a.start);
    const e = timeToMin(a.end);
    if (cluster.length && s >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= s);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(e);
    } else {
      laneEnds[lane] = e;
    }
    result.set(a.id, { lane, lanes: 0 });
    cluster.push(a.id);
    clusterEnd = Math.max(clusterEnd, e);
  }
  flush();
  return result;
}

/** Primeiro compromisso por concluir que ainda não terminou (a decorrer ou futuro). */
export function nextUpcoming(items: Appointment[], now: Date): Appointment | null {
  const sorted = sortAppointments(items);
  for (const a of sorted) {
    if (a.done) continue;
    if (endDateTime(a).getTime() > now.getTime()) return a;
  }
  return null;
}

/** Milissegundos até à próxima meia-noite local. */
export function msUntilNextMidnight(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  return next.getTime() - now.getTime();
}
