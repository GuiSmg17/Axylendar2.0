import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  capitalize,
  computeFreeGaps,
  formatDayMonth,
  layoutLanes,
  minToTime,
  relativeDayLabel,
  timeToMin,
  WEEKDAYS_LONG,
  weekdayIndex,
} from '../../../shared/dates';
import type { Appointment } from '../../../shared/types';
import { T } from '../../i18n/pt';
import { Icon } from '../ui/Icon';
import './agenda.css';

interface Props {
  dateKey: string;
  todayKey: string;
  now: Date;
  items: Appointment[];
  onAdd: (start?: string) => void;
  onEdit: (a: Appointment) => void;
  onToggle: (a: Appointment) => void;
}

const HOUR_H = 62;
const SNAP = 15;

function fmtGap(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Agenda diária: linha temporal vertical com compromissos, espaços livres e hora atual. */
export function DayAgenda({ dateKey, todayKey, now, items, onAdd, onEdit, onToggle }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const isToday = dateKey === todayKey;

  const { startH, endH } = useMemo(() => {
    let s = 7;
    let e = 22;
    for (const a of items) {
      s = Math.min(s, Math.floor(timeToMin(a.start) / 60));
      e = Math.max(e, Math.ceil(timeToMin(a.end) / 60));
    }
    return { startH: s, endH: Math.min(24, e) };
  }, [items]);

  const rangeStart = startH * 60;
  const rangeEnd = endH * 60;
  const trackH = (endH - startH) * HOUR_H;
  const yOf = (min: number) => ((min - rangeStart) / 60) * HOUR_H;

  const lanes = useMemo(() => layoutLanes(items), [items]);
  const gaps = useMemo(() => {
    let from = rangeStart;
    if (isToday) from = Math.max(from, Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30);
    return computeFreeGaps(items, from, rangeEnd, 60);
  }, [items, rangeStart, rangeEnd, isToday, now]);

  const done = items.filter((i) => i.done).length;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const showNow = isToday && nowMin >= rangeStart && nowMin <= rangeEnd;

  // ao mudar de dia, mostrar a zona mais relevante
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let focus = 8 * 60;
    if (items.length) focus = timeToMin(items[0].start);
    if (isToday && !items.length) focus = nowMin;
    if (isToday && items.length) {
      const next = items.find((i) => timeToMin(i.end) > nowMin);
      focus = next ? Math.min(timeToMin(next.start), nowMin) : nowMin;
    }
    el.scrollTo({ top: Math.max(0, yOf(focus) - HOUR_H * 0.9), behavior: 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateKey]);

  const minuteAt = (clientY: number, track: HTMLElement): number => {
    const y = clientY - track.getBoundingClientRect().top;
    const raw = rangeStart + (y / HOUR_H) * 60;
    return Math.max(rangeStart, Math.min(rangeEnd - 30, Math.floor(raw / SNAP) * SNAP));
  };

  const dayName = WEEKDAYS_LONG[weekdayIndex(dateKey)];
  const progress = items.length ? (done / items.length) * 100 : 0;

  return (
    <section className="agenda card" aria-label="Agenda do dia">
      <header className="agenda__head">
        <div>
          <div className="agenda__rel">{relativeDayLabel(dateKey, todayKey)}</div>
          <h2 className="agenda__title">
            {capitalize(dayName)}
            <span>{formatDayMonth(dateKey)}</span>
          </h2>
        </div>
        <button className="btn btn--primary" onClick={() => onAdd()}>
          <Icon name="plus" size={17} stroke={2.6} />
          {T.agenda.add}
        </button>
      </header>

      <div className="agenda__progress">
        <div className="agenda__bar">
          <i style={{ width: `${progress}%` }} />
        </div>
        <span>
          {items.length ? `${done}/${items.length} ${T.agenda.done}` : T.agenda.empty}
        </span>
      </div>

      <div className="agenda__scroll" ref={scrollRef}>
        <div className="timeline" style={{ height: trackH + 24 }}>
          <div className="timeline__hours">
            {Array.from({ length: endH - startH + 1 }, (_, i) => (
              <span key={i} style={{ top: i * HOUR_H }}>
                {String(startH + i).padStart(2, '0')}:00
              </span>
            ))}
          </div>

          <div
            className="timeline__track"
            style={{ height: trackH }}
            onMouseMove={(e) => {
              if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.slot) {
                setHover(minuteAt(e.clientY, e.currentTarget));
              } else setHover(null);
            }}
            onMouseLeave={() => setHover(null)}
            onClick={(e) => {
              if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.slot) {
                onAdd(minToTime(minuteAt(e.clientY, e.currentTarget)));
              }
            }}
          >
            {Array.from({ length: endH - startH }, (_, i) => (
              <div key={i} className="timeline__line" style={{ top: i * HOUR_H }} />
            ))}

            {items.length === 0 && (
              <div className="timeline__empty" data-slot="1">
                <b data-slot="1">{T.agenda.freeDay}</b>
                <span data-slot="1">{T.agenda.freeDayHint}</span>
              </div>
            )}

            {items.length > 0 &&
              gaps.map((g) => (
                <button
                  key={g.start}
                  className="gap"
                  style={{ top: yOf(g.start) + 3, height: yOf(g.end) - yOf(g.start) - 6 }}
                  onClick={() => onAdd(minToTime(g.start))}
                  title={`${T.agenda.addAt} ${minToTime(g.start)}`}
                >
                  <span>
                    {T.agenda.free} · {minToTime(g.start)}–{minToTime(g.end)} · {fmtGap(g.end - g.start)}
                  </span>
                </button>
              ))}

            {hover !== null && (
              <div className="ghost" style={{ top: yOf(hover) }}>
                <Icon name="plus" size={13} stroke={2.8} /> {T.agenda.addAt} {minToTime(hover)}
              </div>
            )}

            {items.map((a) => {
              const lane = lanes.get(a.id) ?? { lane: 0, lanes: 1 };
              const s = timeToMin(a.start);
              const e = timeToMin(a.end);
              const h = Math.max(((e - s) / 60) * HOUR_H - 3, 30);
              const compact = h < 50;
              return (
                <div
                  key={a.id}
                  className={`ev ${a.done ? 'is-done' : ''} ${compact ? 'ev--compact' : ''}`}
                  style={
                    {
                      top: yOf(s) + 1,
                      height: h,
                      left: `calc(${(lane.lane / lane.lanes) * 100}% + 4px)`,
                      width: `calc(${100 / lane.lanes}% - 8px)`,
                      '--c': a.color,
                    } as CSSProperties
                  }
                  onClick={() => onEdit(a)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onEdit(a);
                  }}
                  title={T.agenda.edit}
                >
                  <button
                    className="ev__check"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggle(a);
                    }}
                    aria-label={a.done ? T.agenda.markUndone : T.agenda.markDone}
                    aria-pressed={a.done}
                  >
                    {a.done && <Icon name="check" size={13} stroke={3.4} />}
                  </button>
                  <div className="ev__text">
                    <strong>{a.title}</strong>
                    <span>
                      {a.start}–{a.end}
                      {a.location && !compact ? ` · ${a.location}` : ''}
                    </span>
                  </div>
                </div>
              );
            })}

            {showNow && (
              <div className="nowline" style={{ top: yOf(nowMin) }}>
                <i />
                <span>{T.agenda.now}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
