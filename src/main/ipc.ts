import { Menu, Notification, app, ipcMain } from 'electron';
import { FEATURES } from '../shared/config';
import { toKey } from '../shared/dates';
import { CH } from '../shared/ipc';
import type { NavigatePayload } from '../shared/ipc';
import type { AppInfo, AppointmentInput, Settings } from '../shared/types';
import type { Notifier } from './notifier';
import type { Repository } from './store';
import { applyPetVisibility, setPetEnabled } from './pet';
import { broadcast, isPetVisible, setMascotWindowVisible, setPetInteractive, showMainWindow } from './windows';

export function applyLoginItem(openAtLogin: boolean): void {
  // Em desenvolvimento não registamos o executável do Electron no arranque do Windows.
  if (!app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin, args: ['--hidden'] });
}

export function registerIpc(store: Repository, notifier: Notifier): void {
  const changed = () => broadcast(CH.evDataChanged);

  ipcMain.handle(CH.listAppointments, () => store.listAppointments());

  ipcMain.handle(CH.saveAppointment, (_e, input: AppointmentInput) => {
    const saved = store.saveAppointment(input);
    changed();
    return saved;
  });

  ipcMain.handle(CH.removeAppointment, (_e, id: string) => {
    store.removeAppointment(String(id));
    changed();
  });

  ipcMain.handle(CH.setDone, (_e, id: string, done: boolean) => {
    const a = store.setDone(String(id), Boolean(done));
    changed();
    return a;
  });

  ipcMain.handle(CH.getSettings, () => store.getSettings());

  ipcMain.handle(CH.setSettings, (_e, patch: Partial<Settings>) => {
    const next = store.setSettings(patch ?? {});
    if (typeof patch?.launchAtStartup === 'boolean') applyLoginItem(next.launchAtStartup);
    if (typeof patch?.floatingMascot === 'boolean') applyPetVisibility(next.floatingMascot);
    return next;
  });

  ipcMain.handle(CH.listNotifications, () => store.listNotifications());
  ipcMain.handle(CH.markNotificationsRead, () => store.markNotificationsRead());
  ipcMain.handle(CH.clearNotifications, () => store.clearNotifications());

  ipcMain.handle(CH.testNotification, () => {
    const supported = Notification.isSupported();
    notifier.notify(
      {
        kind: 'info',
        title: 'Axylendar',
        body: 'Está tudo a funcionar! Vou avisar-te antes dos teus compromissos.',
        date: toKey(new Date()),
        appointmentId: null,
      },
      { native: true },
    );
    return supported;
  });

  ipcMain.handle(CH.appInfo, (): AppInfo => ({
    version: app.getVersion(),
    platform: process.platform,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    packaged: app.isPackaged,
    floatingMascotSupported: FEATURES.floatingMascot,
  }));

  ipcMain.handle(CH.setMascotWindowVisible, (_e, visible: boolean) => {
    if (!visible) {
      setPetEnabled(store, false);
      return false;
    }
    return setMascotWindowVisible(true);
  });

  ipcMain.handle(CH.petInteractive, (_e, interactive: boolean) => setPetInteractive(Boolean(interactive)));

  ipcMain.handle(CH.openMain, (_e, target?: NavigatePayload) => {
    showMainWindow();
    if (target?.date) broadcast(CH.evNavigate, target);
  });

  ipcMain.handle(CH.petCommand, (_e, cmd: unknown) => {
    if (!isPetVisible() || typeof cmd !== 'object' || cmd === null || typeof (cmd as { kind?: unknown }).kind !== 'string') return false;
    broadcast(CH.evPetCommand, cmd);
    return true;
  });

  ipcMain.handle(CH.petContextMenu, () => {
    Menu.buildFromTemplate([
      { label: 'Abrir Axylendar', click: () => showMainWindow() },
      { type: 'separator' },
      { label: 'Esconder o Axy', click: () => setPetEnabled(store, false) },
    ]).popup();
  });
}
