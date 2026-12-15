import { useCallback, useEffect, useMemo, useState } from 'react';
import { sortAppointments } from '../../shared/dates';
import type { Appointment, AppointmentInput, NotificationEntry, Settings } from '../../shared/types';
import { DEFAULT_SETTINGS } from '../../shared/types';
import { getApi } from '../api';

export function useAppointments() {
  const [items, setItems] = useState<Appointment[]>([]);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    const list = await getApi().appointments.list();
    setItems(sortAppointments(list));
    setLoaded(true);
  }, []);

  useEffect(() => {
    void reload();
    return getApi().on.dataChanged(() => void reload());
  }, [reload]);

  const save = useCallback(async (input: AppointmentInput) => {
    const saved = await getApi().appointments.save(input);
    setItems((prev) => sortAppointments([...prev.filter((a) => a.id !== saved.id), saved]));
    return saved;
  }, []);

  const remove = useCallback(async (id: string) => {
    setItems((prev) => prev.filter((a) => a.id !== id));
    await getApi().appointments.remove(id);
  }, []);

  const setDone = useCallback(async (id: string, done: boolean) => {
    setItems((prev) => prev.map((a) => (a.id === id ? { ...a, done } : a)));
    await getApi().appointments.setDone(id, done);
  }, []);

  const byDate = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const a of items) {
      const arr = map.get(a.date);
      if (arr) arr.push(a);
      else map.set(a.date, [a]);
    }
    return map;
  }, [items]);

  return { items, byDate, loaded, save, remove, setDone };
}

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  useEffect(() => {
    const load = () => void getApi().settings.get().then(setSettings);
    load();
    return getApi().on.settingsChanged(load);
  }, []);

  const update = useCallback(async (patch: Partial<Settings>) => {
    setSettings((s) => ({ ...s, ...patch }));
    const next = await getApi().settings.set(patch);
    setSettings(next);
  }, []);

  return { settings, update };
}

export function useNotificationLog() {
  const [entries, setEntries] = useState<NotificationEntry[]>([]);

  const reload = useCallback(async () => {
    setEntries(await getApi().notifications.list());
  }, []);

  useEffect(() => {
    void reload();
    return getApi().on.notification((n) => setEntries((prev) => [n, ...prev.filter((e) => e.id !== n.id)]));
  }, [reload]);

  const markAllRead = useCallback(async () => {
    setEntries((prev) => prev.map((e) => ({ ...e, read: true })));
    await getApi().notifications.markAllRead();
  }, []);

  const clear = useCallback(async () => {
    setEntries([]);
    await getApi().notifications.clear();
  }, []);

  const unread = entries.filter((e) => !e.read).length;
  return { entries, unread, markAllRead, clear, reload };
}
