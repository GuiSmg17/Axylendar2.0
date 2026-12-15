import { useMemo } from 'react';
import { loadLevel, monthGrid, MONTHS, parseKey } from '../../../shared/dates';
import type { Appointment } from '../../../shared/types';
import './calendar.css';

interface Props {
  year: number;
  todayKey: string;
  selectedDate: string;
  byDate: Map<string, Appointment[]>;
  onPickMonth: (monthKey: string) => void;
  onPickDay: (key: string) => void;
}

function MiniMonth({
  year,
  month0,
  todayKey,
  selectedDate,
  byDate,
  onPickMonth,
  onPickDay,
}: Omit<Props, 'year'> & { year: number; month0: number }) {
  const keys = useMemo(() => monthGrid(year, month0), [year, month0]);
  const monthKey = `${year}-${String(month0 + 1).padStart(2, '0')}`;
  const total = keys.reduce((n, k) => (k.startsWith(monthKey) ? n + (byDate.get(k)?.length ?? 0) : n), 0);
  const isCurrent = todayKey.startsWith(monthKey);

  return (
    <div className={`mini card ${isCurrent ? 'mini--current' : ''}`}>
      <button className="mini__title" onClick={() => onPickMonth(monthKey)}>
        <span>{MONTHS[month0]}</span>
        {total > 0 && <small>{total}</small>}
      </button>
      <div className="mini__grid">
        {keys.map((k) => {
          const inMonth = k.startsWith(monthKey);
          if (!inMonth) return <span key={k} />;
          const level = loadLevel(byDate.get(k)?.length ?? 0);
          return (
            <button
              key={k}
              className={`mini__day lv-${level} ${k === todayKey ? 'is-today' : ''} ${k === selectedDate ? 'is-selected' : ''}`}
              onClick={() => onPickDay(k)}
              aria-label={k}
            >
              {parseKey(k).d}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Visão geral dos 12 meses do ano, com a carga de cada dia. */
export function YearView({ year, ...rest }: Props) {
  return (
    <div className="year">
      {Array.from({ length: 12 }, (_, i) => (
        <MiniMonth key={i} year={year} month0={i} {...rest} />
      ))}
    </div>
  );
}
