import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  addMonths,
  computeFreeGaps,
  dayDiff,
  layoutLanes,
  monthGrid,
  msUntilNextMidnight,
  toKey,
  weekdayIndex,
  formatDuration,
} from '../src/shared/dates';
import { buildDayMessage, buildNewDayText, reminderMessage } from '../src/shared/messages';
import { findDueReminders } from '../src/shared/reminders';
import type { Appointment } from '../src/shared/types';

function appt(p: Partial<Appointment>): Appointment {
  return {
    id: 'x',
    title: 'Teste',
    date: '2026-12-01',
    start: '09:00',
    end: '10:00',
    description: '',
    location: '',
    category: 'reuniao',
    color: '#7C6CF0',
    reminderMinutes: null,
    done: false,
    createdAt: '',
    updatedAt: '',
    ...p,
  };
}

test('datas: chaves locais e aritmética de dias', () => {
  assert.equal(toKey(new Date(2026, 11, 1)), '2026-12-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(dayDiff('2026-12-07', '2026-12-09'), 2);
  assert.equal(dayDiff('2026-03-28', '2026-03-30'), 2); // atravessa mudança de hora
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(weekdayIndex('2026-12-07'), 0); // segunda-feira
});

test('grelha mensal: 42 dias a começar na segunda-feira', () => {
  const g = monthGrid(2026, 11);
  assert.equal(g.length, 42);
  assert.equal(weekdayIndex(g[0]), 0);
  assert.ok(g.includes('2026-12-01'));
  assert.ok(g.includes('2026-12-31'));
});

test('meia-noite: tempo até ao próximo dia', () => {
  assert.equal(msUntilNextMidnight(new Date(2026, 11, 1, 23, 59, 0)), 60_000);
  assert.equal(msUntilNextMidnight(new Date(2026, 11, 1, 0, 0, 0)), 86_400_000);
});

test('formatação de durações', () => {
  assert.equal(formatDuration(15), '15 minutos');
  assert.equal(formatDuration(60), '1 hora');
  assert.equal(formatDuration(90), '1 hora e 30 minutos');
  assert.equal(formatDuration(2880), '2 dias');
});

test('intervalos livres e colunas sobrepostas', () => {
  const items = [appt({ start: '09:00', end: '10:00' }), appt({ start: '14:00', end: '15:00' })];
  const gaps = computeFreeGaps(items, 8 * 60, 18 * 60, 60);
  assert.deepEqual(gaps, [
    { start: 480, end: 540 },
    { start: 600, end: 840 },
    { start: 900, end: 1080 },
  ]);
  const lanes = layoutLanes([
    { id: 'a', start: '09:00', end: '10:30' },
    { id: 'b', start: '10:00', end: '11:00' },
    { id: 'c', start: '12:00', end: '13:00' },
  ]);
  assert.deepEqual(lanes.get('a'), { lane: 0, lanes: 2 });
  assert.deepEqual(lanes.get('b'), { lane: 1, lanes: 2 });
  assert.deepEqual(lanes.get('c'), { lane: 0, lanes: 1 });
});

test('mensagem de boas-vindas à meia-noite', () => {
  const items = [
    appt({ id: '1', category: 'reuniao', start: '09:00', end: '10:00' }),
    appt({ id: '2', category: 'consulta', start: '11:00', end: '12:00' }),
    appt({ id: '3', category: 'tarefa', start: '16:00', end: '17:00' }),
  ];
  assert.equal(
    buildNewDayText('2026-12-01', items),
    'Bom dia! Hoje é dia 1 de dezembro. Tens uma reunião às 09:00, uma consulta às 11:00 e uma tarefa às 16:00.',
  );
  assert.equal(
    buildNewDayText('2026-12-02', items),
    'Bom dia! Hoje é dia 2 de dezembro. Hoje não tens compromissos agendados. Parece um bom dia para organizar algumas coisas!',
  );
});

test('mensagens contextuais do dia', () => {
  const now = new Date(2026, 11, 1, 8, 0);
  const three = [
    appt({ id: '1', start: '09:00', end: '10:00' }),
    appt({ id: '2', start: '11:00', end: '12:00' }),
    appt({ id: '3', start: '16:00', end: '17:00' }),
  ];
  const m = buildDayMessage({ dateKey: '2026-12-01', todayKey: '2026-12-01', now, items: three });
  assert.match(m.text, /^Hoje tens três compromissos\. Vamos organizar o dia!/);
  const allDone = three.map((a) => ({ ...a, done: true }));
  const d = buildDayMessage({ dateKey: '2026-12-01', todayKey: '2026-12-01', now, items: allDone });
  assert.equal(d.text, 'Parabéns! Já concluíste todas as tarefas de hoje!');
  assert.equal(d.mood, 'celebrating');
  const quiet = buildDayMessage({ dateKey: '2026-12-01', todayKey: '2026-12-01', now, items: three.slice(0, 1) });
  assert.match(quiet.text, /^Hoje parece ser um dia mais tranquilo\. Aproveita!/);
});

test('texto do lembrete', () => {
  const a = appt({ category: 'reuniao', start: '09:00', title: 'Reunião da equipa' });
  const r = reminderMessage(a, 15);
  assert.equal(r.title, 'Reunião da equipa · 09:00');
  assert.equal(r.body, 'Daqui a 15 minutos tens uma reunião. Está na hora de te preparares!');
});

test('lembretes devidos: não repetem, não disparam depois do início', () => {
  const a = appt({ id: 'r', reminderMinutes: 15 });
  const before = new Date(2026, 11, 1, 8, 44);
  const inWindow = new Date(2026, 11, 1, 8, 50);
  const after = new Date(2026, 11, 1, 9, 5);
  assert.equal(findDueReminders([a], before, {}).length, 0);
  const due = findDueReminders([a], inWindow, {});
  assert.equal(due.length, 1);
  assert.equal(due[0].minutesLeft, 10);
  assert.equal(findDueReminders([a], inWindow, { [due[0].key]: 'x' }).length, 0);
  assert.equal(findDueReminders([a], after, {}).length, 0);
  assert.equal(findDueReminders([{ ...a, done: true }], inWindow, {}).length, 0);
});
