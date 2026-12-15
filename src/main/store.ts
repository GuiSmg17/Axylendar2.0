import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { categoryById } from '../shared/categories';
import { isValidKey, isValidTime, timeToMin } from '../shared/dates';
import { DEFAULT_SETTINGS } from '../shared/types';
import type { Appointment, AppointmentInput, NotificationEntry, Settings } from '../shared/types';

/**
 * Contrato de armazenamento. Hoje é implementado por um ficheiro JSON (JsonStore);
 * para migrar para SQLite basta escrever outra classe que cumpra esta interface.
 */
export interface Repository {
  listAppointments(): Appointment[];
  saveAppointment(input: AppointmentInput): Appointment;
  removeAppointment(id: string): void;
  setDone(id: string, done: boolean): Appointment | null;
  getSettings(): Settings;
  setSettings(patch: Partial<Settings>): Settings;
  listNotifications(): NotificationEntry[];
  addNotification(n: Omit<NotificationEntry, 'id' | 'read' | 'firedAt'>): NotificationEntry;
  markNotificationsRead(): void;
  clearNotifications(): void;
  getFired(): Record<string, string>;
  markFired(key: string): void;
  getMeta(): Meta;
  setMeta(patch: Partial<Meta>): void;
  flush(): void;
}

export interface Meta {
  trayHintShown: boolean;
}

interface DbShape {
  version: 1;
  appointments: Appointment[];
  settings: Settings;
  notifications: NotificationEntry[];
  fired: Record<string, string>;
  meta: Meta;
}

const MAX_NOTIFICATIONS = 100;

function emptyDb(): DbShape {
  return {
    version: 1,
    appointments: [],
    settings: { ...DEFAULT_SETTINGS },
    notifications: [],
    fired: {},
    meta: { trayHintShown: false },
  };
}

/** Valida e normaliza dados vindos da interface. Lança Error com mensagem em português. */
export function sanitizeInput(input: AppointmentInput): AppointmentInput {
  const title = String(input.title ?? '').trim().slice(0, 200);
  if (!title) throw new Error('O título é obrigatório.');
  if (!isValidKey(input.date)) throw new Error('Data inválida.');
  if (!isValidTime(input.start) || !isValidTime(input.end)) throw new Error('Hora inválida.');
  if (timeToMin(input.end) <= timeToMin(input.start)) {
    throw new Error('A hora de fim tem de ser depois da hora de início.');
  }
  const category = categoryById(input.category) ? input.category : 'pessoal';
  const color = /^#[0-9a-fA-F]{6}$/.test(String(input.color)) ? input.color : '#7C6CF0';
  let reminder: number | null = null;
  if (input.reminderMinutes != null) {
    const r = Math.round(Number(input.reminderMinutes));
    if (!Number.isFinite(r) || r < 0 || r > 60 * 24 * 60) throw new Error('Aviso inválido.');
    reminder = r;
  }
  return {
    id: input.id,
    title,
    date: input.date,
    start: input.start,
    end: input.end,
    description: String(input.description ?? '').slice(0, 5000),
    location: String(input.location ?? '').trim().slice(0, 300),
    category,
    color,
    reminderMinutes: reminder,
    done: Boolean(input.done),
  };
}

export class JsonStore implements Repository {
  private db: DbShape = emptyDb();
  private timer: NodeJS.Timeout | null = null;
  private dirty = false;

  constructor(private readonly file: string) {
    this.load();
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.file)) return;
      const raw = fs.readFileSync(this.file, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DbShape>;
      const base = emptyDb();
      this.db = {
        version: 1,
        appointments: Array.isArray(parsed.appointments) ? parsed.appointments : base.appointments,
        settings: { ...base.settings, ...(parsed.settings ?? {}) },
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        fired: parsed.fired && typeof parsed.fired === 'object' ? parsed.fired : {},
        meta: { ...base.meta, ...(parsed.meta ?? {}) },
      };
      // cópia de segurança do último estado válido
      fs.copyFileSync(this.file, `${this.file}.bak`);
    } catch (err) {
      console.error('[store] ficheiro de dados ilegível, a preservar cópia:', err);
      try {
        fs.renameSync(this.file, `${this.file}.corrupt-${Date.now()}`);
      } catch {
        /* ignorar */
      }
      this.db = emptyDb();
    }
    this.pruneFired();
  }

  /** Remove registos de avisos já mostrados de compromissos que deixaram de existir. */
  private pruneFired(): void {
    const ids = new Set(this.db.appointments.map((a) => a.id));
    for (const key of Object.keys(this.db.fired)) {
      if (!ids.has(key.split('|')[0])) delete this.db.fired[key];
    }
  }

  private scheduleSave(): void {
    this.dirty = true;
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, 150);
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.dirty) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.db, null, 2), 'utf8');
      fs.renameSync(tmp, this.file); // escrita atómica
      this.dirty = false;
    } catch (err) {
      console.error('[store] falha ao guardar:', err);
    }
  }

  listAppointments(): Appointment[] {
    return this.db.appointments.map((a) => ({ ...a }));
  }

  saveAppointment(raw: AppointmentInput): Appointment {
    const input = sanitizeInput(raw);
    const now = new Date().toISOString();
    const idx = input.id ? this.db.appointments.findIndex((a) => a.id === input.id) : -1;
    let result: Appointment;
    if (idx >= 0) {
      const prev = this.db.appointments[idx];
      result = { ...prev, ...input, id: prev.id, done: input.done ?? prev.done, createdAt: prev.createdAt, updatedAt: now };
      this.db.appointments[idx] = result;
    } else {
      result = {
        ...input,
        id: randomUUID(),
        done: Boolean(input.done),
        createdAt: now,
        updatedAt: now,
      } as Appointment;
      this.db.appointments.push(result);
    }
    this.scheduleSave();
    return { ...result };
  }

  removeAppointment(id: string): void {
    this.db.appointments = this.db.appointments.filter((a) => a.id !== id);
    this.pruneFired();
    this.scheduleSave();
  }

  setDone(id: string, done: boolean): Appointment | null {
    const a = this.db.appointments.find((x) => x.id === id);
    if (!a) return null;
    a.done = done;
    a.updatedAt = new Date().toISOString();
    this.scheduleSave();
    return { ...a };
  }

  getSettings(): Settings {
    return { ...this.db.settings };
  }

  setSettings(patch: Partial<Settings>): Settings {
    const next = { ...this.db.settings };
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
      if (typeof patch[k] === 'boolean') next[k] = patch[k] as boolean;
    }
    this.db.settings = next;
    this.scheduleSave();
    return { ...next };
  }

  listNotifications(): NotificationEntry[] {
    return this.db.notifications.map((n) => ({ ...n }));
  }

  addNotification(n: Omit<NotificationEntry, 'id' | 'read' | 'firedAt'>): NotificationEntry {
    const entry: NotificationEntry = { ...n, id: randomUUID(), read: false, firedAt: new Date().toISOString() };
    this.db.notifications.unshift(entry);
    if (this.db.notifications.length > MAX_NOTIFICATIONS) this.db.notifications.length = MAX_NOTIFICATIONS;
    this.scheduleSave();
    return { ...entry };
  }

  markNotificationsRead(): void {
    for (const n of this.db.notifications) n.read = true;
    this.scheduleSave();
  }

  clearNotifications(): void {
    this.db.notifications = [];
    this.scheduleSave();
  }

  getFired(): Record<string, string> {
    return this.db.fired;
  }

  markFired(key: string): void {
    this.db.fired[key] = new Date().toISOString();
    this.scheduleSave();
  }

  getMeta(): Meta {
    return { ...this.db.meta };
  }

  setMeta(patch: Partial<Meta>): void {
    this.db.meta = { ...this.db.meta, ...patch };
    this.scheduleSave();
  }
}
