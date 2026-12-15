import { useEffect, useState } from 'react';
import type { AppInfo, Settings } from '../../../shared/types';
import { getApi } from '../../api';
import { T } from '../../i18n/pt';
import type { PetCommand } from '../../../shared/ipc';
import { Dialog } from '../ui/Dialog';
import './settings.css';

interface Props {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onClose: () => void;
}

function Switch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint: string;
}) {
  return (
    <label className="switch-row">
      <span>
        <b>{label}</b>
        <small>{hint}</small>
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <i className="switch" />
    </label>
  );
}

const LAB: Array<{ title: string; items: Array<[string, PetCommand]> }> = [
  {
    title: 'Travessuras',
    items: [
      ['Dançar', { kind: 'antic', name: 'dance' }],
      ['Espirrar', { kind: 'antic', name: 'sneeze' }],
      ['Tropeçar', { kind: 'antic', name: 'trip' }],
      ['Perseguir a cauda', { kind: 'antic', name: 'chaseTail' }],
      ['Olhar para o vazio', { kind: 'antic', name: 'stare' }],
      ['Adormecer de repente', { kind: 'antic', name: 'suddenNap' }],
      ['Espreguiçar', { kind: 'antic', name: 'stretch' }],
    ],
  },
  {
    title: 'Reações',
    items: [
      ['Salto mortal', { kind: 'celebrate', how: 'flip' }],
      ['Confetes', { kind: 'celebrate', how: 'confetti' }],
      ['Chapéu de festa', { kind: 'celebrate', how: 'party' }],
      ['Ficar tonto', { kind: 'antic', name: 'dizzy' }],
      ['Desmaiar', { kind: 'antic', name: 'faint' }],
    ],
  },
  {
    title: 'Ecrã e sono',
    items: [
      ['Espreitar do lado', { kind: 'peek' }],
      ['Desaparecer 25 s', { kind: 'away' }],
      ['Voltar já', { kind: 'return' }],
      ['Ir dormir 14 s', { kind: 'sleep' }],
    ],
  },
  {
    title: 'Compromisso a chegar (45 s)',
    items: [
      ['Calmo', { kind: 'urgency', level: 0 }],
      ['≤ 30 min', { kind: 'urgency', level: 1 }],
      ['≤ 10 min (pânico)', { kind: 'urgency', level: 2 }],
      ['≤ 5 min (cronómetro)', { kind: 'urgency', level: 3 }],
    ],
  },
  {
    title: 'Estação',
    items: [
      ['Automática', { kind: 'season', season: 'auto' }],
      ['Verão', { kind: 'season', season: 'summer' }],
      ['Outono', { kind: 'season', season: 'autumn' }],
      ['Inverno', { kind: 'season', season: 'winter' }],
      ['Primavera', { kind: 'season', season: 'spring' }],
    ],
  },
];

export function SettingsDialog({ settings, onChange, onClose }: Props) {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [testMsg, setTestMsg] = useState('');
  const [labMsg, setLabMsg] = useState('');
  const runLab = async (c: PetCommand) => {
    const ok = await getApi().mascotWindow.command(c);
    setLabMsg(ok ? '' : 'O Axy está escondido: liga “Axy no ambiente de trabalho” acima.');
  };

  useEffect(() => {
    void getApi().app.info().then(setInfo);
  }, []);

  const sendTest = async () => {
    const ok = await getApi().notifications.sendTest();
    setTestMsg(ok ? T.settings.testSent : T.settings.testUnsupported);
  };

  return (
    <Dialog
      title={T.settings.title}
      onClose={onClose}
      width={500}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <button className="btn btn--primary" onClick={onClose}>
            {T.settings.close}
          </button>
        </>
      }
    >
      <div className="settings">
        <Switch
          checked={settings.launchAtStartup}
          onChange={(v) => onChange({ launchAtStartup: v })}
          label={T.settings.startup}
          hint={T.settings.startupHint}
        />
        <Switch
          checked={settings.floatingMascot}
          onChange={(v) => onChange({ floatingMascot: v })}
          label={T.settings.pet}
          hint={T.settings.petHint}
        />
        <Switch
          checked={settings.nativeNotifications}
          onChange={(v) => onChange({ nativeNotifications: v })}
          label={T.settings.native}
          hint={T.settings.nativeHint}
        />
        <Switch
          checked={settings.closeToTray}
          onChange={(v) => onChange({ closeToTray: v })}
          label={T.settings.tray}
          hint={T.settings.trayHint}
        />

        <div className="settings__test">
          <button className="btn btn--ghost" onClick={sendTest}>
            {T.settings.test}
          </button>
          {testMsg && <span>{testMsg}</span>}
        </div>

        <details className="lab">
          <summary>Laboratório do Axy (experimentar animações)</summary>
          {LAB.map((g) => (
            <div key={g.title} className="lab__group">
              <b>{g.title}</b>
              <div className="lab__btns">
                {g.items.map(([label, cmd]) => (
                  <button key={label} className="btn btn--ghost lab__btn" onClick={() => void runLab(cmd)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {labMsg && <p className="lab__msg">{labMsg}</p>}
        </details>

        {info && (
          <dl className="settings__info">
            <dt>{T.settings.timezone}</dt>
            <dd>{info.timeZone}</dd>
            <dt>{T.settings.version}</dt>
            <dd>{info.version}</dd>
          </dl>
        )}
      </div>
    </Dialog>
  );
}
