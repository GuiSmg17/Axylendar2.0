import type { Antic, Season } from './personality';
import type { AppInfo, Appointment, AppointmentInput, NotificationEntry, Settings } from './types';

/** Nomes dos canais IPC (processo principal ⇄ interface). */
export const CH = {
  listAppointments: 'appointments:list',
  saveAppointment: 'appointments:save',
  removeAppointment: 'appointments:remove',
  setDone: 'appointments:setDone',
  getSettings: 'settings:get',
  setSettings: 'settings:set',
  listNotifications: 'notifications:list',
  markNotificationsRead: 'notifications:markRead',
  clearNotifications: 'notifications:clear',
  testNotification: 'notifications:test',
  appInfo: 'app:info',
  setMascotWindowVisible: 'mascot:setVisible',
  petInteractive: 'pet:interactive',
  petContextMenu: 'pet:context-menu',
  petCommand: 'pet:command',
  openMain: 'app:open-main',
  // eventos: processo principal → interface
  evDataChanged: 'ev:data-changed',
  evNotification: 'ev:notification',
  evClockSync: 'ev:clock-sync',
  evNavigate: 'ev:navigate',
  evSettingsChanged: 'ev:settings-changed',
  evCursor: 'ev:cursor',
  evPetCommand: 'ev:pet-command',
  evTaskbar: 'ev:taskbar',
} as const;

export type Unsubscribe = () => void;

export interface CursorPayload {
  x: number;
  y: number;
  /** segundos sem actividade do utilizador no sistema. */
  idleS: number;
}

/** Comandos de teste para experimentar as animações do Axy (Definições → Laboratório do Axy). */
export type PetCommand =
  | { kind: 'antic'; name: Antic }
  | { kind: 'peek' }
  | { kind: 'away' }
  | { kind: 'return' }
  | { kind: 'sleep' }
  | { kind: 'urgency'; level: 0 | 1 | 2 | 3 }
  | { kind: 'celebrate'; how: 'flip' | 'confetti' | 'party' }
  | { kind: 'season'; season: Season | 'auto' };

export interface TaskbarPayload {
  /** Altura da barra de tarefas em píxeis (DIP). */
  height: number;
  /** true se a barra se esconde automaticamente. */
  autoHide: boolean;
  /** true enquanto a barra está visível (sempre, se não se esconde). */
  shown: boolean;
}

export interface NavigatePayload {
  date: string;
  appointmentId?: string;
}

/**
 * API exposta à interface em `window.axylendar` (via preload).
 * A interface só conhece este contrato: o armazenamento (JSON hoje, SQLite amanhã)
 * e o sistema de notificações vivem no processo principal.
 */
export interface AxylendarApi {
  appointments: {
    list(): Promise<Appointment[]>;
    save(input: AppointmentInput): Promise<Appointment>;
    remove(id: string): Promise<void>;
    setDone(id: string, done: boolean): Promise<Appointment | null>;
  };
  settings: {
    get(): Promise<Settings>;
    set(patch: Partial<Settings>): Promise<Settings>;
  };
  notifications: {
    list(): Promise<NotificationEntry[]>;
    markAllRead(): Promise<void>;
    clear(): Promise<void>;
    sendTest(): Promise<boolean>;
  };
  app: {
    info(): Promise<AppInfo>;
    /** Mostra a janela principal (opcionalmente num dia). */
    openMain(target?: NavigatePayload): Promise<void>;
  };
  /** Janela transparente do Axy sobre a barra de tarefas. */
  mascotWindow: {
    setVisible(visible: boolean): Promise<boolean>;
    /** true enquanto o rato está sobre o personagem (caso contrário a janela deixa passar os cliques). */
    setInteractive(interactive: boolean): Promise<void>;
    contextMenu(): Promise<void>;
    /** Envia um comando de teste ao Axy (devolve false se ele estiver escondido). */
    command(cmd: PetCommand): Promise<boolean>;
  };
  on: {
    dataChanged(cb: () => void): Unsubscribe;
    notification(cb: (n: NotificationEntry) => void): Unsubscribe;
    clockSync(cb: () => void): Unsubscribe;
    navigate(cb: (p: NavigatePayload) => void): Unsubscribe;
    settingsChanged(cb: () => void): Unsubscribe;
    /** Cursor do sistema em coordenadas da janela do Axy (só chega a essa janela). */
    cursor(cb: (p: CursorPayload) => void): Unsubscribe;
    /** Estado da barra de tarefas (para o Axy subir para cima dela quando aparece). */
    taskbar(cb: (p: TaskbarPayload) => void): Unsubscribe;
    petCommand(cb: (c: PetCommand) => void): Unsubscribe;
  };
}
