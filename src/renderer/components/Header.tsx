import { MONTHS } from '../../shared/dates';
import { T } from '../i18n/pt';
import { Icon } from './ui/Icon';

export type ViewMode = 'month' | 'year';

interface Props {
  monthKey: string;
  view: ViewMode;
  unread: number;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onView: (v: ViewMode) => void;
  onNew: () => void;
  onNotifications: () => void;
  onSettings: () => void;
}

export function Header(p: Props) {
  const [y, m] = p.monthKey.split('-').map(Number);
  return (
    <header className="header">
      <div className="brand">
        <div className="brand__dot">
          <Icon name="calendar" size={17} stroke={2.2} />
        </div>
        <span>{T.app.name}</span>
      </div>

      <div className="header__nav">
        <button className="icon-btn" onClick={p.onPrev} aria-label={T.header.prev}>
          <Icon name="chevronLeft" />
        </button>
        <button className="icon-btn" onClick={p.onNext} aria-label={T.header.next}>
          <Icon name="chevronRight" />
        </button>
      </div>

      <h1 className="header__title">
        {p.view === 'month' ? MONTHS[m - 1] : ''}
        <small>{y}</small>
      </h1>

      <button className="today-btn" onClick={p.onToday}>
        {T.header.today}
      </button>

      <div className="header__spacer" />

      <div className="segmented" role="group" aria-label="Vista">
        <button aria-pressed={p.view === 'month'} onClick={() => p.onView('month')}>
          {T.header.month}
        </button>
        <button aria-pressed={p.view === 'year'} onClick={() => p.onView('year')}>
          {T.header.year}
        </button>
      </div>

      <button className="icon-btn" onClick={p.onNotifications} aria-label={T.header.notifications} title={T.header.notifications}>
        <Icon name="bell" />
        {p.unread > 0 && <span className="badge">{p.unread > 9 ? '9+' : p.unread}</span>}
      </button>
      <button className="icon-btn" onClick={p.onSettings} aria-label={T.header.settings} title={T.header.settings}>
        <Icon name="gear" />
      </button>
      <button className="btn btn--primary" onClick={p.onNew}>
        <Icon name="plus" size={17} stroke={2.6} />
        {T.header.newItem}
      </button>
    </header>
  );
}
