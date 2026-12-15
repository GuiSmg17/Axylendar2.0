import { Menu, Tray, nativeImage } from 'electron';
import type { MenuItemConstructorOptions } from 'electron';
import { APP_NAME } from '../shared/config';
import { formatDayMonth } from '../shared/dates';
import type { Appointment } from '../shared/types';
import { resourcePath, toggleMainWindow } from './windows';

let tray: Tray | null = null;
let buildMenu: () => MenuItemConstructorOptions[] = () => [];

export function createTray(menu: () => MenuItemConstructorOptions[]): Tray {
  buildMenu = menu;
  const icon = nativeImage.createFromPath(resourcePath('icon.png')).resize({ width: 32, height: 32 });
  tray = new Tray(icon);
  tray.setToolTip(APP_NAME);
  tray.on('click', toggleMainWindow);
  refreshTrayMenu();
  return tray;
}

/** Reconstrói o menu (ex.: quando o Axy é mostrado/escondido). */
export function refreshTrayMenu(): void {
  tray?.setContextMenu(Menu.buildFromTemplate(buildMenu()));
}

export function updateTrayTooltip(next: Appointment | null): void {
  if (!tray) return;
  if (!next) {
    tray.setToolTip(`${APP_NAME} — sem compromissos por vir`);
    return;
  }
  const day = formatDayMonth(next.date);
  tray.setToolTip(`${APP_NAME} — próximo: ${next.title} (${day}, ${next.start})`);
}
