import type { CategoryId } from './categories';

/**
 * Datas e horas são guardadas como texto local ("hora de parede"):
 *  - date:  "YYYY-MM-DD"
 *  - start/end: "HH:mm"
 * Isto evita deslocações por fuso horário/horário de verão: um compromisso às 09:00
 * é sempre às 09:00 no relógio do dispositivo.
 */
export interface Appointment {
  id: string;
  title: string;
  date: string;
  start: string;
  end: string;
  description: string;
  location: string;
  category: CategoryId;
  color: string;
  /** Minutos de antecedência do aviso; null = sem aviso. */
  reminderMinutes: number | null;
  done: boolean;
  createdAt: string;
  updatedAt: string;
}

export type AppointmentInput = Omit<Appointment, 'id' | 'createdAt' | 'updatedAt' | 'done'> & {
  id?: string;
  done?: boolean;
};

export interface Settings {
  launchAtStartup: boolean;
  nativeNotifications: boolean;
  closeToTray: boolean;
  /** Axy a passear pela barra de tarefas (janela transparente no ambiente de trabalho). */
  floatingMascot: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  launchAtStartup: false,
  nativeNotifications: true,
  closeToTray: true,
  floatingMascot: true,
};

export interface NotificationEntry {
  id: string;
  kind: 'reminder' | 'newday' | 'info';
  title: string;
  body: string;
  /** Dia (YYYY-MM-DD) a que a notificação se refere. */
  date: string;
  appointmentId: string | null;
  firedAt: string;
  read: boolean;
}

export interface AppInfo {
  version: string;
  platform: string;
  timeZone: string;
  packaged: boolean;
  floatingMascotSupported: boolean;
}
