import { startDateTime } from './dates';
import type { Appointment } from './types';

export function reminderKey(a: Appointment): string {
  return `${a.id}|${a.date}|${a.start}|${a.reminderMinutes}`;
}

/** Momento em que o aviso deve ser mostrado (ou null se não tiver aviso). */
export function remindAt(a: Appointment): Date | null {
  if (a.reminderMinutes == null) return null;
  return new Date(startDateTime(a).getTime() - a.reminderMinutes * 60_000);
}

export interface DueReminder {
  appointment: Appointment;
  key: string;
  minutesLeft: number;
}

/**
 * Lembretes a mostrar agora: já passou a hora do aviso, o compromisso ainda não começou,
 * não está concluído e o aviso ainda não foi mostrado. Se a aplicação esteve fechada ou o
 * computador em suspensão, o aviso é mostrado assim que possível (desde que ainda não tenha começado).
 */
export function findDueReminders(
  items: Appointment[],
  now: Date,
  fired: Record<string, string>,
): DueReminder[] {
  const due: DueReminder[] = [];
  for (const a of items) {
    if (a.done) continue;
    const at = remindAt(a);
    if (!at) continue;
    const key = reminderKey(a);
    if (fired[key]) continue;
    const start = startDateTime(a);
    if (now.getTime() >= at.getTime() && now.getTime() < start.getTime()) {
      due.push({ appointment: a, key, minutesLeft: Math.ceil((start.getTime() - now.getTime()) / 60_000) });
    }
  }
  return due.sort((x, y) => x.minutesLeft - y.minutesLeft);
}

/** Próximos avisos agendados (ainda por mostrar), por ordem cronológica. */
export function upcomingReminders(
  items: Appointment[],
  now: Date,
  fired: Record<string, string> = {},
  limit = 5,
): { appointment: Appointment; at: Date }[] {
  const out: { appointment: Appointment; at: Date }[] = [];
  for (const a of items) {
    if (a.done) continue;
    const at = remindAt(a);
    if (!at || fired[reminderKey(a)]) continue;
    if (startDateTime(a).getTime() <= now.getTime()) continue;
    out.push({ appointment: a, at });
  }
  return out.sort((x, y) => x.at.getTime() - y.at.getTime()).slice(0, limit);
}
