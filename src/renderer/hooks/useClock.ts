import { useCallback, useEffect, useRef, useState } from 'react';
import { msUntilNextMidnight, toKey } from '../../shared/dates';
import { getApi } from '../api';

export interface DayChange {
  from: string;
  to: string;
  /** true se a mudança aconteceu agora (aplicação a ver a meia-noite), false se foi detetada depois de um período de suspensão. */
  live: boolean;
}

// Só para desenvolvimento: permite simular a meia-noite (window.__axylendarDebug.jumpToMidnight()).
let debugOffsetMs = 0;
const clockNow = () => new Date(Date.now() + debugOffsetMs);

/**
 * Relógio da aplicação (hora local do dispositivo, respeita o fuso horário e o horário de verão).
 *  - atualiza `now` a cada 20 s;
 *  - agenda um temporizador exato para a próxima meia-noite;
 *  - volta a verificar quando a janela fica visível/em foco e quando o processo principal
 *    avisa (retoma da suspensão, mudança de dia);
 *  - `onDayChange` é chamado exatamente uma vez por mudança de dia.
 */
export function useClock(onDayChange: (c: DayChange) => void) {
  const [now, setNow] = useState<Date>(() => clockNow());
  const dayRef = useRef(toKey(now));
  const cbRef = useRef(onDayChange);
  cbRef.current = onDayChange;
  const midnightTimer = useRef<number | undefined>(undefined);

  const check = useCallback(() => {
    const n = clockNow();
    setNow(n);
    const key = toKey(n);
    if (key !== dayRef.current) {
      const from = dayRef.current;
      dayRef.current = key;
      // "live" = estamos a menos de 2 minutos da meia-noite
      const sinceMidnight = n.getHours() * 60 + n.getMinutes();
      cbRef.current({ from, to: key, live: sinceMidnight < 2 });
    }
  }, []);

  const scheduleMidnight = useCallback(() => {
    window.clearTimeout(midnightTimer.current);
    midnightTimer.current = window.setTimeout(() => {
      check();
      scheduleMidnight();
    }, msUntilNextMidnight(clockNow()) + 250);
  }, [check]);

  useEffect(() => {
    scheduleMidnight();
    const interval = window.setInterval(() => {
      check();
    }, 20_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        check();
        scheduleMidnight();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    const off = getApi().on.clockSync(() => {
      check();
      scheduleMidnight();
    });

    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__axylendarDebug = {
        /** Salta para 3 segundos antes da próxima meia-noite. */
        jumpToMidnight: () => {
          const n = new Date(Date.now() + debugOffsetMs);
          debugOffsetMs += msUntilNextMidnight(n) - 3000;
          check();
          scheduleMidnight();
        },
      };
    }

    return () => {
      window.clearTimeout(midnightTimer.current);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      off();
    };
  }, [check, scheduleMidnight]);

  return { now, todayKey: toKey(now) };
}
