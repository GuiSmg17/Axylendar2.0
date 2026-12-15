import { contextBridge, ipcRenderer } from 'electron';
import { CH } from '../shared/ipc';
import type { AxylendarApi, CursorPayload, NavigatePayload, PetCommand, TaskbarPayload, Unsubscribe } from '../shared/ipc';

function subscribe<T>(channel: string, cb: (payload: T) => void): Unsubscribe {
  const handler = (_e: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: AxylendarApi = {
  appointments: {
    list: () => ipcRenderer.invoke(CH.listAppointments),
    save: (input) => ipcRenderer.invoke(CH.saveAppointment, input),
    remove: (id) => ipcRenderer.invoke(CH.removeAppointment, id),
    setDone: (id, done) => ipcRenderer.invoke(CH.setDone, id, done),
  },
  settings: {
    get: () => ipcRenderer.invoke(CH.getSettings),
    set: (patch) => ipcRenderer.invoke(CH.setSettings, patch),
  },
  notifications: {
    list: () => ipcRenderer.invoke(CH.listNotifications),
    markAllRead: () => ipcRenderer.invoke(CH.markNotificationsRead),
    clear: () => ipcRenderer.invoke(CH.clearNotifications),
    sendTest: () => ipcRenderer.invoke(CH.testNotification),
  },
  app: {
    info: () => ipcRenderer.invoke(CH.appInfo),
    openMain: (target) => ipcRenderer.invoke(CH.openMain, target),
  },
  mascotWindow: {
    setVisible: (visible) => ipcRenderer.invoke(CH.setMascotWindowVisible, visible),
    setInteractive: (i) => ipcRenderer.invoke(CH.petInteractive, i),
    contextMenu: () => ipcRenderer.invoke(CH.petContextMenu),
    command: (c) => ipcRenderer.invoke(CH.petCommand, c),
  },
  on: {
    dataChanged: (cb) => subscribe<void>(CH.evDataChanged, () => cb()),
    notification: (cb) => subscribe(CH.evNotification, cb),
    clockSync: (cb) => subscribe<void>(CH.evClockSync, () => cb()),
    navigate: (cb) => subscribe<NavigatePayload>(CH.evNavigate, cb),
    settingsChanged: (cb) => subscribe<void>(CH.evSettingsChanged, () => cb()),
    cursor: (cb) => subscribe<CursorPayload>(CH.evCursor, cb),
    taskbar: (cb) => subscribe<TaskbarPayload>(CH.evTaskbar, cb),
    petCommand: (cb) => subscribe<PetCommand>(CH.evPetCommand, cb),
  },
};

contextBridge.exposeInMainWorld('axylendar', api);
