import { useEffect, useMemo } from 'react';
import { formatDayMonth } from '../../../shared/dates';
import { upcomingReminders } from '../../../shared/reminders';
import type { Appointment, NotificationEntry } from '../../../shared/types';
import { T } from '../../i18n/pt';
import { Icon } from '../ui/Icon';
import './notifications.css';

interface Props {
  entries: NotificationEntry[];
  appointments: Appointment[];
  now: Date;
  onClose: () => void;
  onMarkRead: () => void;
  onClear: () => void;
  onOpen: (e: NotificationEntry) => void;
}

function timeLabel(iso: string, now: Date): string {
  const d = new Date(iso);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay ? hm : `${d.getDate()}/${d.getMonth() + 1} ${hm}`;
}

/** Área de notificações: histórico de avisos e próximos avisos agendados. */
export function NotificationsDrawer({ entries, appointments, now, onClose, onMarkRead, onClear, onOpen }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const upcoming = useMemo(
    () => upcomingReminders(appointments, now, {}, 8).filter((u) => u.at.getTime() > now.getTime()).slice(0, 4),
    [appointments, now],
  );

  return (
    <aside className="drawer card" aria-label={T.notifications.title}>
      <header className="drawer__head">
        <h3>{T.notifications.title}</h3>
        <button className="icon-btn" onClick={onClose} aria-label={T.notifications.close}>
          <Icon name="x" />
        </button>
      </header>

      <div className="drawer__body">
        {upcoming.length > 0 && (
          <section className="drawer__section">
            <h4>{T.notifications.upcoming}</h4>
            {upcoming.map(({ appointment: a, at }) => (
              <div key={a.id} className="up">
                <i style={{ background: a.color }} />
                <div>
                  <strong>{a.title}</strong>
                  <span>
                    {formatDayMonth(a.date)}, {a.start} · aviso às{' '}
                    {`${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`}
                  </span>
                </div>
              </div>
            ))}
          </section>
        )}

        {entries.length === 0 ? (
          <div className="drawer__empty">
            <Icon name="bell" size={28} />
            <b>{T.notifications.empty}</b>
            <span>{T.notifications.emptyHint}</span>
          </div>
        ) : (
          <ul className="nlist">
            {entries.map((n) => (
              <li key={n.id}>
                <button className={`nitem ${n.read ? '' : 'is-unread'} nitem--${n.kind}`} onClick={() => onOpen(n)}>
                  <span className="nitem__icon">
                    <Icon name={n.kind === 'newday' ? 'sparkle' : n.kind === 'reminder' ? 'clock' : 'bell'} size={16} />
                  </span>
                  <span className="nitem__text">
                    <strong>{n.title}</strong>
                    <span>{n.body}</span>
                  </span>
                  <time>{timeLabel(n.firedAt, now)}</time>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {entries.length > 0 && (
        <footer className="drawer__foot">
          <button className="chip" onClick={onMarkRead}>
            <Icon name="check" size={14} stroke={2.6} />
            {T.notifications.markRead}
          </button>
          <button className="chip" onClick={onClear}>
            <Icon name="trash" size={14} />
            {T.notifications.clear}
          </button>
        </footer>
      )}
    </aside>
  );
}
