import { Menu, Notification, app, powerMonitor, session } from 'electron';
import type { MenuItemConstructorOptions } from 'electron';
import path from 'node:path';
import { APP_ID, APP_NAME } from '../shared/config';
import { toKey } from '../shared/dates';
import { applyLoginItem, registerIpc } from './ipc';
import { Notifier } from './notifier';
import { applyPetVisibility, setPetEnabled } from './pet';
import { Scheduler } from './scheduler';
import { JsonStore } from './store';
import { createTray, updateTrayTooltip } from './tray';
import {
  createMainWindow,
  getMainWindow,
  isQuitting,
  resourcePath,
  setQuitting,
  showMainWindow,
  watchDisplays,
} from './windows';

// Necessário para que as notificações do Windows mostrem o nome/ícone da aplicação.
app.setAppUserModelId(APP_ID);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  void main();
}

async function main(): Promise<void> {
  app.on('second-instance', () => showMainWindow());

  await app.whenReady();

  if (process.platform === 'win32') Menu.setApplicationMenu(null);

  if (app.isPackaged) {
    session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
      cb({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:",
          ],
        },
      });
    });
  }

  const store = new JsonStore(path.join(app.getPath('userData'), 'axylendar-data.json'));
  const notifier = new Notifier(store);
  registerIpc(store, notifier);

  // Mantém o estado do arranque com o Windows coerente com a definição guardada.
  applyLoginItem(store.getSettings().launchAtStartup);

  const startHidden =
    process.argv.includes('--hidden') || (app.getLoginItemSettings().wasOpenedAtLogin ?? false);

  const trayMenu = (): MenuItemConstructorOptions[] => [
    { label: `Abrir ${APP_NAME}`, click: showMainWindow },
    {
      label: 'Axy no ambiente de trabalho',
      type: 'checkbox',
      checked: store.getSettings().floatingMascot,
      click: (item) => setPetEnabled(store, item.checked),
    },
    { type: 'separator' },
    {
      label: 'Sair',
      click: () => {
        setQuitting(true);
        app.quit();
      },
    },
  ];
  createTray(trayMenu);
  watchDisplays();
  createMainWindow({
    startHidden,
    onClose: (e) => {
      if (isQuitting()) return;
      if (!store.getSettings().closeToTray) {
        setQuitting(true);
        app.quit();
        return;
      }
      e.preventDefault();
      getMainWindow()?.hide();
      if (!store.getMeta().trayHintShown) {
        store.setMeta({ trayHintShown: true });
        if (Notification.isSupported()) {
          new Notification({
            title: APP_NAME,
            body: 'Continuo em segundo plano para te avisar dos compromissos. Fecha-me pela bandeja do sistema.',
            icon: resourcePath('icon.png'),
          }).show();
        }
        notifier.notify(
          {
            kind: 'info',
            title: 'Em segundo plano',
            body: 'Fechar a janela mantém o Axylendar na bandeja para continuares a receber avisos. Podes alterar isto nas definições.',
            date: toKey(new Date()),
            appointmentId: null,
          },
          { native: false },
        );
      }
    },
  });

  // O Axy aparece na barra de tarefas mesmo quando a janela principal arranca escondida.
  applyPetVisibility(store.getSettings().floatingMascot);

  const scheduler = new Scheduler(store, notifier, updateTrayTooltip);
  scheduler.start();

  powerMonitor.on('resume', () => scheduler.resync());
  powerMonitor.on('unlock-screen', () => scheduler.resync());

  app.on('before-quit', () => {
    setQuitting(true);
    scheduler.stop();
    store.flush();
  });

  // Com a janela escondida na bandeja a aplicação continua a correr.
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && isQuitting()) app.quit();
  });

  app.on('activate', () => showMainWindow());
}
