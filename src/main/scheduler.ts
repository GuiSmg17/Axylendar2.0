import { SCHEDULER_TICK_MS } from '../shared/config';
import { nextUpcoming, toKey } from '../shared/dates';
import { CH } from '../shared/ipc';
import { buildNewDayText, reminderMessage } from '../shared/messages';
import { findDueReminders } from '../shared/reminders';
import type { Appointment } from '../shared/types';
import type { Notifier } from './notifier';
import type { Repository } from './store';
import { broadcast } from './windows';

/**
 * Agendador do processo principal: corre mesmo com a janela minimizada ou escondida na bandeja.
 *  - dispara lembretes de compromissos (notificação nativa + registo na aplicação);
 *  - deteta a mudança de dia (hora local do dispositivo) e avisa a interface.
 */
export class Scheduler {
  private timer: NodeJS.Timeout | null = null;
  private lastDay = toKey(new Date());

  constructor(
    private readonly store: Repository,
    private readonly notifier: Notifier,
    private readonly onNextChanged: (next: Appointment | null) => void,
  ) {}

  start(): void {
    this.tick();
    this.timer = setInterval(() => this.tick(), SCHEDULER_TICK_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Chamado quando o computador acorda da suspensão ou o relógio muda. */
  resync(): void {
    this.tick();
    broadcast(CH.evClockSync);
  }

  private tick(): void {
    const now = new Date();
    const items = this.store.listAppointments();

    const today = toKey(now);
    if (today !== this.lastDay) {
      this.lastDay = today;
      // Boas-vindas ao novo dia: registadas na área de notificações (sem toast à meia-noite)
      // e a interface é avisada para animar a transição.
      this.notifier.notify(
        {
          kind: 'newday',
          title: 'Novo dia',
          body: buildNewDayText(today, items),
          date: today,
          appointmentId: null,
        },
        { native: false },
      );
      broadcast(CH.evClockSync);
    }

    for (const due of findDueReminders(items, now, this.store.getFired())) {
      const msg = reminderMessage(due.appointment, due.minutesLeft);
      this.store.markFired(due.key);
      this.notifier.notify(
        {
          kind: 'reminder',
          title: msg.title,
          body: msg.body,
          date: due.appointment.date,
          appointmentId: due.appointment.id,
        },
        { native: true },
      );
    }

    this.onNextChanged(nextUpcoming(items, now));
  }
}
