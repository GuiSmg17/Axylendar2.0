import { useMemo, useRef } from 'react';
import { loadLevel, monthGrid, WEEKDAYS_SHORT, parseKey } from '../../../shared/dates';
import type { Mood } from '../../../shared/messages';
import type { Appointment } from '../../../shared/types';
import { T } from '../../i18n/pt';
import { MascotLayer } from './MascotLayer';
import './calendar.css';

interface Props {
  /** "YYYY-MM" do mês visível. */
  monthKey: string;
  selectedDate: string;
  todayKey: string;
  byDate: Map<string, Appointment[]>;
  mood: Mood;
  bubble: { id: number; text: string };
  burst: number;
  onSelect: (key: string) => void;
  onPoke: () => void;
}

const MAX_DOTS = 4;

export function MonthView({ monthKey, selectedDate, todayKey, byDate, mood, bubble, burst, onSelect, onPoke }: Props) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [y, m] = monthKey.split('-').map(Number);
  const keys = useMemo(() => monthGrid(y, m - 1), [y, m]);

  return (
    <div className="month card">
      <div className="month__weekdays">
        {WEEKDAYS_SHORT.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>

      <div className="month__grid" ref={gridRef}>
        {keys.map((key) => {
          const items = byDate.get(key) ?? [];
          const { d, m: cm } = parseKey(key);
          const outside = cm !== m;
          const level = loadLevel(items.length);
          const pending = items.filter((i) => !i.done).length;
          const cls = [
            'cell',
            `lv-${level}`,
            outside ? 'cell--out' : '',
            key === todayKey ? 'cell--today' : '',
            key === selectedDate ? 'cell--selected' : '',
            items.length > 0 && pending === 0 ? 'cell--alldone' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <button
              key={key}
              data-key={key}
              className={cls}
              onClick={() => onSelect(key)}
              aria-label={`${d} — ${T.agenda.count(items.length)}`}
              aria-pressed={key === selectedDate}
            >
              <span className="cell__num">{d}</span>
              {items.length > 0 && (
                <span className="cell__dots">
                  {items.slice(0, MAX_DOTS).map((a) => (
                    <i key={a.id} className={a.done ? 'is-done' : ''} style={{ background: a.color }} />
                  ))}
                  {items.length > MAX_DOTS && <b>+{items.length - MAX_DOTS}</b>}
                </span>
              )}
            </button>
          );
        })}
        <MascotLayer
          gridRef={gridRef}
          targetKey={selectedDate}
          monthKey={monthKey}
          mood={mood}
          bubble={bubble}
          burst={burst}
          onPoke={onPoke}
          pending={(byDate.get(todayKey) ?? []).filter((a) => !a.done).length}
        />
      </div>

      <div className="legend">
        {(['free', 'light', 'busy', 'packed'] as const).map((l) => (
          <span key={l}>
            <i className={`legend__sw lv-${l}`} />
            {T.legend[l]}
          </span>
        ))}
      </div>
    </div>
  );
}
