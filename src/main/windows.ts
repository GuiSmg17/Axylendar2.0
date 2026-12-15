import { BrowserWindow, app, powerMonitor, screen, shell } from 'electron';
import path from 'node:path';
import { APP_NAME, FEATURES } from '../shared/config';
import { CH } from '../shared/ipc';

let mainWindow: BrowserWindow | null = null;
let mascotWindow: BrowserWindow | null = null;
let cursorTimer: NodeJS.Timeout | null = null;
let quitting = false;

export const resourcePath = (...p: string[]) => path.join(__dirname, '..', 'resources', ...p);
const preloadPath = path.join(__dirname, 'preload.js');

export function setQuitting(v: boolean): void {
  quitting = v;
}
export const isQuitting = () => quitting;

function rendererUrl(hash = ''): { url?: string; file?: string; hash: string } {
  if (!app.isPackaged) return { url: 'http://localhost:5173/', hash };
  return { file: path.join(__dirname, '..', 'dist', 'renderer', 'index.html'), hash };
}

function load(win: BrowserWindow, hash = ''): void {
  const t = rendererUrl(hash);
  if (t.url) void win.loadURL(t.url + (hash ? `#${hash}` : ''));
  else void win.loadFile(t.file!, { hash: hash || undefined });
}

function harden(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('http://localhost:5173') && !url.startsWith('file://')) e.preventDefault();
  });
}

const webPreferences = {
  preload: preloadPath,
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  spellcheck: false,
} as const;

export function createMainWindow(opts: {
  startHidden: boolean;
  onClose: (e: Electron.Event) => void;
}): BrowserWindow {
  const win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 1040,
    minHeight: 700,
    show: false,
    title: APP_NAME,
    backgroundColor: '#F8F4EF',
    icon: resourcePath('icon.png'),
    autoHideMenuBar: true,
    webPreferences,
  });
  harden(win);
  win.once('ready-to-show', () => {
    if (!opts.startHidden) win.show();
  });
  win.on('close', opts.onClose);
  win.on('closed', () => {
    mainWindow = null;
  });
  load(win);
  if (!app.isPackaged) win.webContents.openDevTools({ mode: 'detach' });
  mainWindow = win;
  return win;
}

export const getMainWindow = () => mainWindow;

export function showMainWindow(): void {
  const win = mainWindow;
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

export function toggleMainWindow(): void {
  const win = mainWindow;
  if (!win) return;
  if (win.isVisible() && win.isFocused()) win.hide();
  else showMainWindow();
}

/** Envia um evento a todas as janelas (principal e, no futuro, a do personagem). */
export function broadcast(channel: string, payload?: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  }
}

const PET_WINDOW_HEIGHT = 220;
const DEFAULT_TASKBAR_HEIGHT = 48;

/**
 * Barra de tarefas do Windows: se a área de trabalho ocupa o ecrã inteiro, a barra está
 * configurada para se esconder automaticamente (ou está noutro ecrã).
 */
function taskbarInfo(): { height: number; autoHide: boolean } {
  const d = screen.getPrimaryDisplay();
  const used = d.bounds.height - d.workArea.height;
  if (used >= 16) return { height: used, autoHide: false };
  return { height: DEFAULT_TASKBAR_HEIGHT, autoHide: true };
}

function petBounds(): Electron.Rectangle {
  // Faixa transparente com a largura do ecrã principal, encostada ao fundo da área de
  // trabalho (por cima da barra de tarefas) ou ao fundo do ecrã se a barra se esconde.
  const d = screen.getPrimaryDisplay();
  const { workArea, bounds } = d;
  const bottom = taskbarInfo().autoHide ? bounds.y + bounds.height : workArea.y + workArea.height;
  return { x: workArea.x, y: bottom - PET_WINDOW_HEIGHT, width: workArea.width, height: PET_WINDOW_HEIGHT };
}

export const isPetVisible = (): boolean => Boolean(mascotWindow && !mascotWindow.isDestroyed() && mascotWindow.isVisible());

/** Mostra ou esconde o Axy no ambiente de trabalho (janela transparente, sempre visível). */
export function setMascotWindowVisible(visible: boolean): boolean {
  if (!FEATURES.floatingMascot) return false;
  if (!visible) {
    stopCursorFeed();
    if (mascotWindow && !mascotWindow.isDestroyed()) mascotWindow.close();
    mascotWindow = null;
    return false;
  }
  if (mascotWindow && !mascotWindow.isDestroyed()) return true;

  const win = new BrowserWindow({
    ...petBounds(),
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    focusable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    title: `${APP_NAME} — Axy`,
    webPreferences,
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  // Deixa passar os cliques; a interface avisa quando o rato está sobre o Axy.
  win.setIgnoreMouseEvents(true, { forward: true });
  harden(win);
  win.once('ready-to-show', () => win.showInactive());
  win.on('closed', () => {
    if (mascotWindow === win) mascotWindow = null;
    stopCursorFeed();
  });
  load(win, '/mascot');
  startCursorFeed(win);
  mascotWindow = win;
  return true;
}

function stopCursorFeed(): void {
  if (cursorTimer) clearInterval(cursorTimer);
  cursorTimer = null;
}

/**
 * A janela do Axy deixa passar o rato, por isso não recebe eventos de movimento fora do
 * personagem. Lemos o cursor do sistema e enviamo-lo (em coordenadas da janela) para que
 * o Axy possa seguir o rato com os olhos e a cabeça.
 */
function startCursorFeed(win: BrowserWindow): void {
  stopCursorFeed();
  let lastX = NaN;
  let lastY = NaN;
  let lastIdle = -1;
  let lastSent = 0;
  let shown = false;
  let hideAt = 0;
  let lastTb = '';
  let lastRaise = 0;
  const sendTaskbar = (force = false) => {
    const info = taskbarInfo();
    const payload = { height: info.height, autoHide: info.autoHide, shown: info.autoHide ? shown : true };
    const k = JSON.stringify(payload);
    if (k === lastTb && !force) return;
    lastTb = k;
    win.webContents.send(CH.evTaskbar, payload);
  };
  win.webContents.on('did-finish-load', () => sendTaskbar(true));
  cursorTimer = setInterval(() => {
    if (win.isDestroyed() || !win.isVisible()) return;
    const p = screen.getCursorScreenPoint();
    const b = win.getContentBounds();
    const x = p.x - b.x;
    const y = p.y - b.y;
    const idleS = powerMonitor.getSystemIdleTime();
    const now = Date.now();

    // barra de tarefas escondida: aparece quando o rato encosta ao fundo do ecrã e esconde-se
    // pouco depois de o rato a deixar
    const d = screen.getPrimaryDisplay();
    const info = taskbarInfo();
    if (info.autoHide) {
      const bottom = d.bounds.y + d.bounds.height;
      const onScreen = p.x >= d.bounds.x && p.x < d.bounds.x + d.bounds.width;
      const atEdge = onScreen && p.y >= bottom - 2;
      const overBar = onScreen && p.y >= bottom - info.height - 4;
      if (atEdge) {
        shown = true;
        hideAt = 0;
      } else if (shown && !overBar) {
        if (!hideAt) hideAt = now + 700;
        else if (now >= hideAt) {
          shown = false;
          hideAt = 0;
        }
      } else if (shown && overBar) {
        hideAt = 0;
      }
    } else shown = true;
    sendTaskbar();
    // a barra do Windows sobe-se a si própria: voltamos a pôr o Axy por cima
    if (shown && info.autoHide && now - lastRaise > 400) {
      lastRaise = now;
      win.moveTop();
    }

    if (x === lastX && y === lastY && Math.abs(idleS - lastIdle) < 5 && now - lastSent < 4000) return;
    lastX = x;
    lastY = y;
    lastIdle = idleS;
    lastSent = now;
    win.webContents.send(CH.evCursor, { x, y, idleS });
  }, 60);
}

export function setPetInteractive(interactive: boolean): void {
  if (!mascotWindow || mascotWindow.isDestroyed()) return;
  if (interactive) mascotWindow.setIgnoreMouseEvents(false);
  else mascotWindow.setIgnoreMouseEvents(true, { forward: true });
}

export function watchDisplays(): void {
  const reposition = () => {
    if (mascotWindow && !mascotWindow.isDestroyed()) mascotWindow.setBounds(petBounds());
  };
  screen.on('display-metrics-changed', reposition);
  screen.on('display-added', reposition);
  screen.on('display-removed', reposition);
}
