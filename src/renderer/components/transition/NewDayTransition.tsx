import { useEffect, useMemo } from 'react';
import { capitalize, formatLongDate } from '../../../shared/dates';
import { T } from '../../i18n/pt';
import { Icon } from '../ui/Icon';
import './transition.css';

interface Props {
  dateKey: string;
  onDone: () => void;
}

export const NEW_DAY_TOTAL_MS = 3600;

/** Animação de transição à meia-noite: noite estrelada → alvorada, com a nova data. */
export function NewDayTransition({ dateKey, onDone }: Props) {
  useEffect(() => {
    const t = window.setTimeout(onDone, NEW_DAY_TOTAL_MS);
    return () => window.clearTimeout(t);
  }, [onDone]);

  const stars = useMemo(
    () =>
      Array.from({ length: 46 }, () => ({
        x: Math.random() * 100,
        y: Math.random() * 70,
        s: 1.5 + Math.random() * 2.5,
        d: Math.random() * 1.6,
      })),
    [],
  );

  return (
    <div className="newday" role="status" aria-live="polite">
      <div className="newday__sky" />
      <div className="newday__stars">
        {stars.map((s, i) => (
          <i key={i} style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s, animationDelay: `${s.d}s` }} />
        ))}
      </div>
      <div className="newday__moon">
        <Icon name="moon" size={64} stroke={1.6} />
      </div>
      <div className="newday__sun" />
      <div className="newday__text">
        <small>{T.transition.newDay}</small>
        <h1>{capitalize(formatLongDate(dateKey))}</h1>
      </div>
    </div>
  );
}
