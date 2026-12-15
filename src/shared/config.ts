export const APP_ID = 'pt.axylendar.app';
export const APP_NAME = 'Axylendar';
export const MASCOT_NAME = 'Axy';

/** O personagem descansa entre estas horas (hora local do dispositivo). */
export const NIGHT_START_HOUR = 20;
export const NIGHT_END_HOUR = 7;

/** Intervalo do agendador do processo principal (lembretes e mudança de dia). */
export const SCHEDULER_TICK_MS = 15_000;

export const FEATURES = {
  /** Axy a passear pela barra de tarefas (interruptor geral; o utilizador liga/desliga nas definições). */
  floatingMascot: true,
} as const;

export function isNightHour(hour: number): boolean {
  return hour >= NIGHT_START_HOUR || hour < NIGHT_END_HOUR;
}
