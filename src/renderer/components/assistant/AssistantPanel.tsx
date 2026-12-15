import type { Message } from '../../../shared/messages';
import { MASCOT_NAME } from '../../../shared/config';
import { T } from '../../i18n/pt';
import { Icon } from '../ui/Icon';
import { Mascot } from '../mascot/Mascot';
import './assistant.css';

interface Props {
  message: Message;
  sleeping: boolean;
  isToday: boolean;
  onAdd: () => void;
  onGoToday: () => void;
}

/** Área lateral do assistente: avatar expressivo + mensagem sobre o dia selecionado. */
export function AssistantPanel({ message, sleeping, isToday, onAdd, onGoToday }: Props) {
  return (
    <section className={`assistant card ${sleeping ? 'is-sleeping' : ''}`} aria-label="Assistente">
      <div className="assistant__avatar">
        <Mascot mood={message.mood} size={86} variant="portrait" />
      </div>
      <div className="assistant__main">
        <div className="assistant__who">
          <strong>{MASCOT_NAME}</strong>
          <span>{sleeping ? T.assistant.resting : T.assistant.role}</span>
        </div>
        <p key={message.text} className="assistant__bubble">
          {message.text}
        </p>
        <div className="assistant__actions">
          <button className="chip chip--accent" onClick={onAdd}>
            <Icon name="plus" size={15} stroke={2.4} />
            {T.assistant.addItem}
          </button>
          {!isToday && (
            <button className="chip" onClick={onGoToday}>
              <Icon name="arrow" size={15} stroke={2.2} />
              {T.assistant.goToday}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
