/**
 * Personalidade do Axy (lógica pura, sem interface): necessidades próprias que variam ao
 * longo do dia, escolha de travessuras e comentários sobre o que o utilizador faz.
 * Tudo o que é aleatório recebe `rand` por parâmetro para poder ser testado.
 */
export type Antic =
  | 'dance'
  | 'sneeze'
  | 'trip'
  | 'chaseTail'
  | 'stare'
  | 'suddenNap'
  | 'stretch'
  | 'peek'
  // reacções (não saem do sorteio de travessuras)
  | 'flip'
  | 'dizzy'
  | 'faint';

export type Season = 'summer' | 'autumn' | 'winter' | 'spring';

/**
 * Estação do ano (hemisfério norte): primavera 20/3–20/6, verão 21/6–22/9,
 * outono 23/9–20/12, inverno 21/12–19/3.
 */
export function seasonOf(date: Date): Season {
  const v = (date.getMonth() + 1) * 100 + date.getDate();
  if (v >= 320 && v <= 620) return 'spring';
  if (v >= 621 && v <= 922) return 'summer';
  if (v >= 923 && v <= 1220) return 'autumn';
  return 'winter';
}

/** Urgência de um compromisso: 0 = calmo, 1 = a despachar-se (≤30 min), 2 = pânico (≤10 min), 3 = cronómetro às costas (≤5 min). */
export function urgencyFor(minutesLeft: number | null): 0 | 1 | 2 | 3 {
  if (minutesLeft === null || minutesLeft < 0) return 0;
  if (minutesLeft <= 5) return 3;
  if (minutesLeft <= 10) return 2;
  if (minutesLeft <= 30) return 1;
  return 0;
}

export interface Needs {
  /** 0 = sem energia, 1 = cheio de energia. */
  energy: number;
  /** 0 = satisfeito, 1 = esfomeado. */
  hunger: number;
  /** 0 = bem acordado, 1 = a cair de sono. */
  sleepiness: number;
}

export type Rand = () => number;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const bump = (h: number, centre: number, width: number) => {
  let d = Math.abs(h - centre);
  if (d > 12) d = 24 - d;
  return Math.exp(-(d * d) / (2 * width * width));
};

/** Necessidades do Axy a uma dada hora. `idleMs` = tempo desde a última interação do utilizador. */
export function needsAt(date: Date, idleMs = 0): Needs {
  const h = date.getHours() + date.getMinutes() / 60;
  const day = Math.max(bump(h, 10.5, 2.6), bump(h, 16.5, 2.8) * 0.9);
  const energy = clamp01(0.12 + day * 0.85 - Math.min(0.2, idleMs / (90 * 60_000)));
  const hunger = clamp01(Math.max(bump(h, 13, 1.1), bump(h, 20, 1.1), bump(h, 10.5, 0.7) * 0.5, bump(h, 16.5, 0.7) * 0.45));
  const night = h >= 20 || h < 7 ? 1 : h >= 18.5 ? (h - 18.5) / 1.5 : 0;
  const sleepiness = clamp01(night * 0.9 + (1 - energy) * 0.45 + bump(h, 14.5, 0.9) * 0.25);
  return { energy, hunger, sleepiness };
}

/** Ritmo de passeio: <1 é mais preguiçoso, >1 mais ágil. */
export function pace(n: Needs): number {
  return 0.65 + n.energy * 0.7;
}

/** Pausa entre decisões (ms), mais longa quando está cansado. */
export function restMs(n: Needs, rand: Rand): number {
  return (2200 + rand() * 4200) * (1.5 - n.energy * 0.7);
}

function weightedPick<T extends string>(table: Array<[T, number]>, rand: Rand): T {
  const total = table.reduce((s, [, w]) => s + Math.max(0, w), 0);
  if (total <= 0) return table[0][0];
  let r = rand() * total;
  for (const [k, w] of table) {
    r -= Math.max(0, w);
    if (r < 0) return k;
  }
  return table[table.length - 1][0];
}

/** Escolhe uma travessura em função do estado do Axy. */
export function pickAntic(n: Needs, rand: Rand): Antic {
  return weightedPick<Antic>(
    [
      ['dance', 0.3 + n.energy * 1.6],
      ['chaseTail', 0.2 + n.energy * 1.2],
      ['peek', 0.7],
      ['trip', 0.5],
      ['sneeze', 0.5],
      ['stare', 0.4 + n.sleepiness * 1.2],
      ['stretch', 0.2 + n.sleepiness * 1.0],
      ['suddenNap', n.sleepiness > 0.55 ? 0.2 + n.sleepiness * 1.4 : 0.05],
    ],
    rand,
  );
}

export const ANTIC_MS: Record<Antic, number> = {
  dance: 4200,
  sneeze: 2200,
  trip: 2400,
  chaseTail: 4800,
  stare: 3600,
  suddenNap: 9000,
  stretch: 3200,
  peek: 3000,
  flip: 1500,
  dizzy: 4200,
  faint: 5200,
};

const ANTIC_LINES: Partial<Record<Antic, string[]>> = {
  sneeze: ['Atchim! Perdão…', 'Atchim! Foi o pó do calendário.'],
  trip: ['Ups! Tropecei nos meus próprios pés.', 'Está tudo bem, foi só o chão que apareceu de repente.'],
  chaseTail: ['Aquela cauda anda a fugir de mim!', 'Já a apanho… já a apanho…'],
  dance: ['Deu-me vontade de dançar!', 'Isto é para animar o dia!'],
  stare: ['…', 'Estava a pensar em algas.'],
  stretch: ['Aaah, que espreguiçadela!'],
  peek: ['Estás aí? Estava só a espreitar.'],
  suddenNap: ['Só vou fechar os olhos um bocadinho…'],
};

export function anticLine(a: Antic, rand: Rand): string | null {
  const l = ANTIC_LINES[a];
  if (!l || rand() > 0.7) return null;
  return l[Math.floor(rand() * l.length) % l.length];
}

export interface CommentContext {
  now: Date;
  /** Compromissos de hoje por concluir. */
  todayPending: number;
  idleMs: number;
  needs: Needs;
}

const WEEKDAY: Record<number, string> = {
  1: 'Mais uma segunda-feira… mas connosco fica mais leve!',
  3: 'Quarta-feira: a semana já vai a meio!',
  5: 'É sexta-feira! O fim-de-semana está quase aí.',
  6: 'Sábado! Hoje a agenda que se porte bem.',
  0: 'Domingo, dia de descansar as barbatanas.',
};

/** Um comentário sobre o que o utilizador anda a fazer, ou `null` se não houver nada a dizer. */
export function pickComment(c: CommentContext, rand: Rand): string | null {
  const h = c.now.getHours();
  const options: string[] = [];
  if (c.idleMs >= 20 * 60_000) {
    options.push('Estás aí? Já não mexes no computador há um bocado.', 'Fiquei sozinho… vou dar uma volta.');
    if (c.idleMs >= 60 * 60_000) options.push('Já passou uma hora! Vai esticar as pernas.');
  }
  if (c.needs.hunger > 0.7) options.push(h < 16 ? 'A minha barriga está a fazer barulhos… já é hora de almoço!' : 'Já deve ser hora de jantar, não achas?');
  if (c.needs.sleepiness > 0.7 && h >= 19) options.push('Estou com sono… e tu não vais descansar?');
  if (c.todayPending >= 5) options.push(`Hoje tens ${c.todayPending} compromissos por fazer. Respira fundo, eu ajudo!`);
  else if (c.todayPending === 0 && h >= 9 && h < 20) options.push('Hoje não tens nada pendente. Que luxo!');
  if (WEEKDAY[c.now.getDay()] && rand() < 0.5) options.push(WEEKDAY[c.now.getDay()]);
  if (h >= 5 && h < 9) options.push('Tão cedo! Já estás de pé?');
  if (h >= 14 && h < 16) options.push('Aquela hora da tarde em que dava jeito uma sesta…');
  if (options.length === 0) return null;
  return options[Math.floor(rand() * options.length) % options.length];
}

/** Para onde olhar, dado o rato relativo ao centro do Axy (px). Devolve -1..1 em cada eixo. */
export function gazeFromOffset(dx: number, dy: number, reach = 260): { x: number; y: number } {
  const f = (v: number) => Math.max(-1, Math.min(1, v / reach));
  return { x: f(dx), y: f(dy) };
}
