import { useMemo, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { CATEGORIES, EVENT_COLORS, REMINDER_PRESETS, categoryById } from '../../../shared/categories';
import type { CategoryId } from '../../../shared/categories';
import { isValidKey, minToTime, timeToMin } from '../../../shared/dates';
import type { Appointment, AppointmentInput } from '../../../shared/types';
import { T } from '../../i18n/pt';
import { Dialog } from '../ui/Dialog';
import './form.css';

export interface Draft {
  id?: string;
  title?: string;
  date: string;
  start?: string;
  end?: string;
  description?: string;
  location?: string;
  category?: CategoryId;
  color?: string;
  reminderMinutes?: number | null;
  done?: boolean;
}

interface Props {
  draft: Draft;
  onSave: (input: AppointmentInput) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onClose: () => void;
}

type ReminderChoice = 'none' | 'custom' | string;
type Unit = 'min' | 'h' | 'd';

function splitCustom(min: number): { value: number; unit: Unit } {
  if (min % 1440 === 0 && min >= 1440) return { value: min / 1440, unit: 'd' };
  if (min % 60 === 0 && min >= 60) return { value: min / 60, unit: 'h' };
  return { value: min, unit: 'min' };
}

export function draftFromAppointment(a: Appointment): Draft {
  return { ...a };
}

export function AppointmentDialog({ draft, onSave, onDelete, onClose }: Props) {
  const editing = Boolean(draft.id);
  const [title, setTitle] = useState(draft.title ?? '');
  const [date, setDate] = useState(draft.date);
  const [start, setStart] = useState(draft.start ?? '09:00');
  const [end, setEnd] = useState(draft.end ?? minToTime(timeToMin(draft.start ?? '09:00') + 60));
  const [description, setDescription] = useState(draft.description ?? '');
  const [location, setLocation] = useState(draft.location ?? '');
  const [category, setCategory] = useState<CategoryId>(draft.category ?? 'pessoal');
  const [color, setColor] = useState(draft.color ?? categoryById(draft.category ?? 'pessoal')!.color);
  const [colorTouched, setColorTouched] = useState(Boolean(draft.color));

  const initialReminder = draft.reminderMinutes === undefined ? 15 : draft.reminderMinutes;
  const isPreset = initialReminder === null || REMINDER_PRESETS.includes(initialReminder);
  const [choice, setChoice] = useState<ReminderChoice>(
    initialReminder === null ? 'none' : isPreset ? String(initialReminder) : 'custom',
  );
  const initialCustom = splitCustom(!isPreset && initialReminder ? initialReminder : 45);
  const [customValue, setCustomValue] = useState(String(initialCustom.value));
  const [customUnit, setCustomUnit] = useState<Unit>(initialCustom.unit);

  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const duration = useMemo(() => Math.max(15, timeToMin(end) - timeToMin(start)), [start, end]);

  const onStartChange = (v: string) => {
    setStart(v);
    if (v) setEnd(minToTime(Math.min(23 * 60 + 59, timeToMin(v) + duration)));
  };

  const pickCategory = (id: CategoryId) => {
    setCategory(id);
    if (!colorTouched) setColor(categoryById(id)!.color);
  };

  const reminderValue = (): number | null | 'invalid' => {
    if (choice === 'none') return null;
    if (choice !== 'custom') return Number(choice);
    const n = Number(customValue);
    if (!Number.isFinite(n) || n < 0) return 'invalid';
    const mult = customUnit === 'min' ? 1 : customUnit === 'h' ? 60 : 1440;
    return Math.round(n * mult);
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!title.trim()) return setError(T.form.errTitle);
    if (!isValidKey(date)) return setError(T.form.errDate);
    if (!start || !end || timeToMin(end) <= timeToMin(start)) return setError(T.form.errTime);
    const reminder = reminderValue();
    if (reminder === 'invalid') return setError(T.form.errReminder);
    setError('');
    setSaving(true);
    try {
      await onSave({
        id: draft.id,
        title: title.trim(),
        date,
        start,
        end,
        description,
        location,
        category,
        color,
        reminderMinutes: reminder,
        done: draft.done,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : T.errors.save);
      setSaving(false);
    }
  };

  return (
    <Dialog
      title={editing ? T.form.editTitle : T.form.newTitle}
      onClose={onClose}
      footer={
        <>
          {editing && onDelete && (
            <button
              type="button"
              className="btn btn--danger"
              onClick={async () => {
                if (!confirmDelete) return setConfirmDelete(true);
                await onDelete(draft.id!);
              }}
            >
              {confirmDelete ? T.form.confirmDelete : T.form.delete}
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            {T.form.cancel}
          </button>
          <button type="submit" form="appt-form" className="btn btn--primary" disabled={saving}>
            {T.form.save}
          </button>
        </>
      }
    >
      <form
        id="appt-form"
        className="form"
        onSubmit={submit}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.ctrlKey) void submit();
        }}
      >
        <label className="field field--wide">
          <span>{T.form.title}</span>
          <input
            data-autofocus
            className="input input--title"
            value={title}
            maxLength={200}
            placeholder={T.form.titlePlaceholder}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>

        <div className="row3">
          <label className="field">
            <span>{T.form.date}</span>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            <span>{T.form.start}</span>
            <input className="input" type="time" value={start} onChange={(e) => onStartChange(e.target.value)} />
          </label>
          <label className="field">
            <span>{T.form.end}</span>
            <input className="input" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
        </div>

        <div className="field field--wide">
          <span>{T.form.category}</span>
          <div className="pills">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`pill ${category === c.id ? 'is-on' : ''}`}
                style={{ '--c': c.color } as CSSProperties}
                onClick={() => pickCategory(c.id)}
                aria-pressed={category === c.id}
              >
                <i />
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field field--wide">
          <span>{T.form.color}</span>
          <div className="swatches">
            {EVENT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`swatch ${color.toLowerCase() === c.toLowerCase() ? 'is-on' : ''}`}
                style={{ background: c }}
                onClick={() => {
                  setColor(c);
                  setColorTouched(true);
                }}
                aria-label={c}
                aria-pressed={color.toLowerCase() === c.toLowerCase()}
              />
            ))}
          </div>
        </div>

        <div className="row2">
          <label className="field">
            <span>{T.form.location}</span>
            <input
              className="input"
              value={location}
              maxLength={300}
              placeholder={T.form.locationPlaceholder}
              onChange={(e) => setLocation(e.target.value)}
            />
          </label>
          <div className="field">
            <span>{T.form.reminder}</span>
            <select className="input" value={choice} onChange={(e) => setChoice(e.target.value)}>
              <option value="none">{T.form.noReminder}</option>
              {REMINDER_PRESETS.filter((p): p is number => p !== null).map((p) => (
                <option key={p} value={String(p)}>
                  {T.reminderPreset(p)}
                </option>
              ))}
              <option value="custom">{T.form.custom}</option>
            </select>
          </div>
        </div>

        {choice === 'custom' && (
          <div className="custom-reminder">
            <input
              className="input"
              type="number"
              min={0}
              step={1}
              value={customValue}
              onChange={(e) => setCustomValue(e.target.value)}
              aria-label={T.form.reminder}
            />
            <select className="input" value={customUnit} onChange={(e) => setCustomUnit(e.target.value as Unit)}>
              <option value="min">{T.form.minutes}</option>
              <option value="h">{T.form.hours}</option>
              <option value="d">{T.form.days}</option>
            </select>
            <span>{T.form.before}</span>
          </div>
        )}

        <label className="field field--wide">
          <span>{T.form.description}</span>
          <textarea
            className="input"
            rows={3}
            value={description}
            placeholder={T.form.descriptionPlaceholder}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>

        {error && (
          <div className="form__error" role="alert">
            {error}
          </div>
        )}
      </form>
    </Dialog>
  );
}
