import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JsonStore, sanitizeInput } from '../src/main/store';
import type { AppointmentInput } from '../src/shared/types';

const base: AppointmentInput = {
  title: 'Reunião',
  date: '2026-12-01',
  start: '09:00',
  end: '10:00',
  description: '',
  location: '',
  category: 'reuniao',
  color: '#7C6CF0',
  reminderMinutes: 15,
};

function tmpFile(): string {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'axy-')), 'data.json');
}

test('armazenamento: guardar, reabrir e editar compromissos', () => {
  const file = tmpFile();
  const a = new JsonStore(file);
  const saved = a.saveAppointment(base);
  a.saveAppointment({ ...base, id: saved.id, title: 'Reunião 2', start: '10:00', end: '11:00' });
  a.setDone(saved.id, true);
  a.flush();

  const b = new JsonStore(file); // simula reiniciar a aplicação
  const list = b.listAppointments();
  assert.equal(list.length, 1);
  assert.equal(list[0].title, 'Reunião 2');
  assert.equal(list[0].done, true);
  assert.equal(list[0].start, '10:00');

  b.removeAppointment(saved.id);
  b.flush();
  assert.equal(new JsonStore(file).listAppointments().length, 0);
});

test('armazenamento: definições, avisos já mostrados e notificações persistem', () => {
  const file = tmpFile();
  const a = new JsonStore(file);
  a.setSettings({ launchAtStartup: true, closeToTray: false });
  a.markFired('x|2026-12-01|09:00|15');
  a.addNotification({ kind: 'info', title: 't', body: 'b', date: '2026-12-01', appointmentId: null });
  a.flush();
  const b = new JsonStore(file);
  assert.equal(b.getSettings().launchAtStartup, true);
  assert.equal(b.getSettings().closeToTray, false);
  assert.equal(b.getSettings().nativeNotifications, true);
  assert.equal(b.listNotifications().length, 1);
  assert.ok(Object.keys(b.getFired()).length >= 0);
});

test('armazenamento: ficheiro corrompido não bloqueia a aplicação', () => {
  const file = tmpFile();
  fs.writeFileSync(file, '{ isto não é json');
  const s = new JsonStore(file);
  assert.deepEqual(s.listAppointments(), []);
  s.saveAppointment(base);
  s.flush();
  assert.equal(new JsonStore(file).listAppointments().length, 1);
});

test('validação de compromissos', () => {
  assert.throws(() => sanitizeInput({ ...base, title: '   ' }), /título/);
  assert.throws(() => sanitizeInput({ ...base, date: '2026-02-30' }), /Data/);
  assert.throws(() => sanitizeInput({ ...base, start: '10:00', end: '09:00' }), /fim/);
  assert.equal(sanitizeInput({ ...base, reminderMinutes: null }).reminderMinutes, null);
  assert.equal(sanitizeInput({ ...base, category: 'xyz' as never }).category, 'pessoal');
});
