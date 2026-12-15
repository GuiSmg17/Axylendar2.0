import { getApi } from './api';

/**
 * Posição do rato em coordenadas da janela actual (clientX/clientY).
 * Na janela principal vem dos eventos do rato; na janela transparente do Axy (que deixa
 * passar os cliques) vem do processo principal, que lê o cursor do sistema.
 */
interface Cursor {
  x: number;
  y: number;
  /** momento (ms) do último movimento. */
  at: number;
  /** velocidade recente em px/s. */
  speed: number;
}

const state: Cursor = { x: -9999, y: -9999, at: 0, speed: 0 };
let started = false;
/** Segundos sem actividade no sistema (só disponível na janela do Axy). */
let systemIdleS = 0;

function push(x: number, y: number) {
  const now = performance.now();
  const dt = Math.max(1, now - state.at);
  const dist = Math.hypot(x - state.x, y - state.y);
  if (state.at > 0 && dist > 0) state.speed = Math.min(6000, (dist / dt) * 1000);
  if (dist > 0 || state.at === 0) state.at = now;
  state.x = x;
  state.y = y;
}

export function startCursorBus(): void {
  if (started) return;
  started = true;
  window.addEventListener('mousemove', (e) => push(e.clientX, e.clientY), { passive: true });
  try {
    getApi().on.cursor((p) => {
      push(p.x, p.y);
      systemIdleS = p.idleS;
    });
  } catch {
    /* pré-visualização no navegador */
  }
}

export function getCursor(): Readonly<Cursor> {
  return state;
}

export function getSystemIdleS(): number {
  return systemIdleS;
}
