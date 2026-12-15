import { Notification } from 'electron';
import { CH } from '../shared/ipc';
import type { NavigatePayload } from '../shared/ipc';
import type { NotificationEntry } from '../shared/types';
import type { Repository } from './store';
import { broadcast, resourcePath, showMainWindow } from './windows';

/**
 * Notificações. Cada notificação é sempre registada na área de notificações da aplicação
 * e, se permitido, também mostrada como notificação nativa do sistema (toast do Windows).
 */
export class Notifier {
  // Mantemos referências: no Windows, toasts coletados pelo GC perdem o evento de clique.
  private live = new Set<Notification>();

  constructor(private readonly store: Repository) {}

  notify(
    entry: Omit<NotificationEntry, 'id' | 'read' | 'firedAt'>,
    opts: { native: boolean },
  ): NotificationEntry {
    const saved = this.store.addNotification(entry);
    broadcast(CH.evNotification, saved);

    if (opts.native && this.store.getSettings().nativeNotifications && Notification.isSupported()) {
      const n = new Notification({
        title: entry.title,
        body: entry.body,
        icon: resourcePath('icon.png'),
        silent: false,
      });
      this.live.add(n);
      const release = () => this.live.delete(n);
      n.on('click', () => {
        showMainWindow();
        const payload: NavigatePayload = {
          date: entry.date,
          appointmentId: entry.appointmentId ?? undefined,
        };
        broadcast(CH.evNavigate, payload);
        release();
      });
      n.on('close', release);
      n.on('failed', release);
      n.show();
    }
    return saved;
  }
}
