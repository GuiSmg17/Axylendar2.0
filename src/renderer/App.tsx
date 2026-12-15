import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addDays, addMonths, monthKeyOf, toKey } from '../shared/dates';
import type { AppointmentInput } from '../shared/types';
import { getApi } from './api';
import { AssistantPanel } from './components/assistant/AssistantPanel';
import { DayAgenda } from './components/agenda/DayAgenda';
import { MonthView } from './components/calendar/MonthView';
import { YearView } from './components/calendar/YearView';
import { AppointmentDialog, draftFromAppointment } from './components/form/AppointmentDialog';
import type { Draft } from './components/form/AppointmentDialog';
import { Header } from './components/Header';
import type { ViewMode } from './components/Header';
import { NotificationsDrawer } from './components/notifications/NotificationsDrawer';
import { SettingsDialog } from './components/settings/SettingsDialog';
import { NEW_DAY_TOTAL_MS, NewDayTransition } from './components/transition/NewDayTransition';
import { useAssistant } from './hooks/useAssistant';
import { useClock } from './hooks/useClock';
import type { DayChange } from './hooks/useClock';
import { useAppointments, useNotificationLog, useSettings } from './hooks/useData';

type Panel = 'none' | 'notifications' | 'settings';

export function App() {
  const data = useAppointments();
  const { settings, update } = useSettings();
  const log = useNotificationLog();

  const dayChangeRef = useRef<(c: DayChange) => void>(() => undefined);
  const { now, todayKey } = useClock((c) => dayChangeRef.current(c));

  const [selected, setSelected] = useState(() => toKey(new Date()));
  const [monthKey, setMonthKey] = useState(() => monthKeyOf(toKey(new Date())));
  const [view, setView] = useState<ViewMode>('month');
  const [dialog, setDialog] = useState<Draft | null>(null);
  const [panel, setPanel] = useState<Panel>('none');
  const [transition, setTransition] = useState<string | null>(null);

  const dayItems = useMemo(() => data.byDate.get(selected) ?? [], [data.byDate, selected]);
  const assistant = useAssistant({ selectedDate: selected, todayKey, now, items: data.items });

  const goToDay = useCallback((key: string) => {
    setSelected(key);
    setMonthKey(monthKeyOf(key));
  }, []);

  // ------------------------------------------------------------ meia-noite
  dayChangeRef.current = (c) => {
    const visible = document.visibilityState === 'visible';
    if (c.live && visible) {
      setTransition(c.to);
      window.setTimeout(() => {
        goToDay(c.to);
        assistant.welcomeNewDay(c.to);
      }, NEW_DAY_TOTAL_MS * 0.42);
    } else {
      goToDay(c.to);
      assistant.welcomeNewDay(c.to);
    }
  };

  // clique numa notificação nativa → abrir o dia respetivo
  useEffect(() => getApi().on.navigate((p) => goToDay(p.date)), [goToDay]);

  // ------------------------------------------------------------ navegação
  const shift = (delta: number) => {
    const target = addMonths(selected, view === 'month' ? delta : delta * 12);
    const next = monthKeyOf(target) === monthKeyOf(todayKey) ? todayKey : target;
    goToDay(next);
  };

  const goToday = () => {
    setView('month');
    goToDay(todayKey);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialog || panel === 'settings') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
      if (e.key in step && view === 'month') {
        e.preventDefault();
        goToDay(addDays(selected, step[e.key]));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, panel, view, selected, goToDay]);

  // ------------------------------------------------------------ compromissos
  const openNew = (start?: string) =>
    setDialog({ date: selected, start, reminderMinutes: 15 });

  const save = async (input: AppointmentInput) => {
    const saved = await data.save(input);
    setDialog(null);
    assistant.react('saved');
    goToDay(saved.date);
  };

  const remove = async (id: string) => {
    await data.remove(id);
    setDialog(null);
    assistant.react('deleted');
  };

  const toggle = async (a: { id: string; title: string; done: boolean; date: string }) => {
    const becomingDone = !a.done;
    const others = (data.byDate.get(a.date) ?? []).filter((i) => i.id !== a.id);
    const allDone = becomingDone && a.date === todayKey && others.every((i) => i.done);
    await data.setDone(a.id, becomingDone);
    assistant.react(allDone ? 'allDone' : becomingDone ? 'done' : 'undone', a.title);
  };

  // ------------------------------------------------------------ notificações
  const closePanel = () => {
    if (panel === 'notifications') void log.markAllRead();
    setPanel('none');
  };

  return (
    <div className="app">
      <Header
        monthKey={monthKey}
        view={view}
        unread={log.unread}
        onPrev={() => shift(-1)}
        onNext={() => shift(1)}
        onToday={goToday}
        onView={setView}
        onNew={() => openNew()}
        onNotifications={() => (panel === 'notifications' ? closePanel() : setPanel('notifications'))}
        onSettings={() => setPanel('settings')}
      />

      <div className="app__body">
        {view === 'month' ? (
          <MonthView
            monthKey={monthKey}
            selectedDate={selected}
            todayKey={todayKey}
            byDate={data.byDate}
            mood={assistant.message.mood}
            bubble={assistant.bubble}
            burst={assistant.burst}
            onSelect={goToDay}
            onPoke={assistant.poke}
          />
        ) : (
          <YearView
            year={Number(monthKey.slice(0, 4))}
            todayKey={todayKey}
            selectedDate={selected}
            byDate={data.byDate}
            onPickMonth={(mk) => {
              goToDay(mk === monthKeyOf(todayKey) ? todayKey : `${mk}-01`);
              setView('month');
            }}
            onPickDay={(k) => {
              goToDay(k);
              setView('month');
            }}
          />
        )}

        <aside className="sidebar">
          <AssistantPanel
            message={assistant.message}
            sleeping={assistant.sleeping}
            isToday={selected === todayKey}
            onAdd={() => openNew()}
            onGoToday={goToday}
          />
          <DayAgenda
            dateKey={selected}
            todayKey={todayKey}
            now={now}
            items={dayItems}
            onAdd={openNew}
            onEdit={(a) => setDialog(draftFromAppointment(a))}
            onToggle={toggle}
          />
          {panel === 'notifications' && (
            <NotificationsDrawer
              entries={log.entries}
              appointments={data.items}
              now={now}
              onClose={closePanel}
              onMarkRead={log.markAllRead}
              onClear={log.clear}
              onOpen={(n) => {
                goToDay(n.date);
                closePanel();
              }}
            />
          )}
        </aside>
      </div>

      {dialog && <AppointmentDialog draft={dialog} onSave={save} onDelete={remove} onClose={() => setDialog(null)} />}
      {panel === 'settings' && <SettingsDialog settings={settings} onChange={update} onClose={closePanel} />}
      {transition && <NewDayTransition dateKey={transition} onDone={() => setTransition(null)} />}
    </div>
  );
}
