export type CategoryId = 'reuniao' | 'consulta' | 'tarefa' | 'trabalho' | 'pessoal' | 'lazer';

export interface CategoryDef {
  id: CategoryId;
  label: string;
  color: string;
  /** Forma usada pelo assistente em frases, ex.: "uma reunião às 09:00". */
  noun?: string;
}

export const CATEGORIES: CategoryDef[] = [
  { id: 'reuniao', label: 'Reunião', color: '#7C6CF0', noun: 'uma reunião' },
  { id: 'consulta', label: 'Consulta', color: '#2FB5A3', noun: 'uma consulta' },
  { id: 'tarefa', label: 'Tarefa', color: '#F2994A', noun: 'uma tarefa' },
  { id: 'trabalho', label: 'Trabalho', color: '#3E8EF0' },
  { id: 'pessoal', label: 'Pessoal', color: '#EE5D83' },
  { id: 'lazer', label: 'Lazer', color: '#6BBF59' },
];

export const EVENT_COLORS = [
  '#EE5D83',
  '#F2994A',
  '#E8B923',
  '#6BBF59',
  '#2FB5A3',
  '#3E8EF0',
  '#7C6CF0',
  '#B56BDB',
];

export function categoryById(id: string): CategoryDef | undefined {
  return CATEGORIES.find((c) => c.id === id);
}

/** Antecedências pré-definidas, em minutos. `null` = sem aviso. */
export const REMINDER_PRESETS: (number | null)[] = [null, 5, 15, 30, 60];
