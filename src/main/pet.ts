import { CH } from '../shared/ipc';
import { refreshTrayMenu } from './tray';
import type { Repository } from './store';
import { broadcast, setMascotWindowVisible } from './windows';

/** Aplica a definição "Axy no ambiente de trabalho" (mostra/esconde a janela). */
export function applyPetVisibility(enabled: boolean): void {
  setMascotWindowVisible(enabled);
  refreshTrayMenu();
}

/** Liga/desliga o Axy no ambiente de trabalho a partir da bandeja ou do menu do próprio Axy. */
export function setPetEnabled(store: Repository, enabled: boolean): void {
  store.setSettings({ floatingMascot: enabled });
  applyPetVisibility(enabled);
  broadcast(CH.evSettingsChanged);
}
