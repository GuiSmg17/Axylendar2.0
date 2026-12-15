import type { AxylendarApi, NavigatePayload } from '../../shared/ipc';
import { DEFAULT_SETTINGS } from '../../shared/types';
import type { Appointment, AppointmentInput, NotificationEntry, Settings } from '../../shared/types';

declare global {
  interface Window {
    axylendar?: AxylendarApi;
  }
}

/**
 * Devolve a API da aplicação. Dentro do Electron é a ponte do preload (armazenamento em disco,
 * notificações nativas). Num navegador normal (desenvolvimento/pré-visualização) usa uma
 * implementação em localStorage, sem lembretes nativos.
 */
export function getApi(): AxylendarApi {
  return window.axylendar ?? browserApi;
}

export const isElectron = (): boolean => Boolean(window.axylendar);

// ---------------------------------------------------------------- fallback de navegador
const LS_KEY = 'axylendar-browser-db';

interface BrowserDb {
  appointments: Appointment[];
  settings: Settings;
  notifications: NotificationEntry[];
}

function readDb(): BrowserDb {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<BrowserDb>;
      return {
        appointments: p.appointments ?? [],
        settings: { ...DEFAULT_SETTINGS, ...(p.settings ?? {}) },
        notifications: p.notifications ?? [],
      };
    }
  } catch {
    /* ignorar */
  }
  return { appointments: [], settings: { ...DEFAULT_SETTINGS }, notifications: [] };
}

function writeDb(db: BrowserDb): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(db));
  } catch {
    /* ignorar */
  }
}

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((cb) => cb());
const uid = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const browserApi: AxylendarApi = {
  appointments: {
    async list() {
      return readDb().appointments;
    },
    async save(input: AppointmentInput) {
      const db = readDb();
      const now = new Date().toISOString();
      const idx = input.id ? db.appointments.findIndex((a) => a.id === input.id) : -1;
      let saved: Appointment;
      if (idx >= 0) {
        saved = { ...db.appointments[idx], ...input, id: db.appointments[idx].id, updatedAt: now, done: input.done ?? db.appointments[idx].done };
        db.appointments[idx] = saved;
      } else {
        saved = { ...input, id: uid(), done: Boolean(input.done), createdAt: now, updatedAt: now } as Appointment;
        db.appointments.push(saved);
      }
      writeDb(db);
      changed();
      return saved;
    },
    async remove(id: string) {
      const db = readDb();
      db.appointments = db.appointments.filter((a) => a.id !== id);
      writeDb(db);
      changed();
    },
    async setDone(id: string, done: boolean) {
      const db = readDb();
      const a = db.appointments.find((x) => x.id === id);
      if (!a) return null;
      a.done = done;
      writeDb(db);
      changed();
      return a;
    },
  },
  settings: {
    async get() {
      return readDb().settings;
    },
    async set(patch: Partial<Settings>) {
      const db = readDb();
      db.settings = { ...db.settings, ...patch };
      writeDb(db);
      return db.settings;
    },
  },
  notifications: {
    async list() {
      return readDb().notifications;
    },
    async markAllRead() {
      const db = readDb();
      db.notifications.forEach((n) => (n.read = true));
      writeDb(db);
    },
    async clear() {
      const db = readDb();
      db.notifications = [];
      writeDb(db);
    },
    async sendTest() {
      return false;
    },
  },
  app: {
    async info() {
      return {
        version: 'web',
        platform: 'browser',
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        packaged: false,
        floatingMascotSupported: false,
      };
    },
    async openMain() {},
  },
  mascotWindow: {
    async setVisible() {
      return false;
    },
    async setInteractive() {},
    async contextMenu() {},
    async command() {
      return false;
    },
  },
  on: {
    dataChanged(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    notification: () => () => undefined,
    clockSync: () => () => undefined,
    navigate: (_cb: (p: NavigatePayload) => void) => () => undefined,
    settingsChanged: () => () => undefined,
    cursor: () => () => undefined,
    taskbar: () => () => undefined,
    petCommand: () => () => undefined,
  },
};
