import type { Bonus, Card, Judgement, NumberCard, Play, Suit } from './types';

const isNum = (c: Card): c is NumberCard => c.kind === 'num';

/** 그 턴에 처음 나온 숫자 카드의 무늬 */
export function leadSuit(plays: Play[]): Suit | null {
  const first = plays.find((p) => isNum(p.card));
  return first && isNum(first.card) ? first.card.suit : null;
}

/** 기준 무늬가 손에 있으면 따라 내야 하고, 특수 카드는 언제든 낼 수 있다. */
export function canPlay(card: Card, hand: Card[], plays: Play[]): boolean {
  if (!isNum(card)) return true;
  const lead = leadSuit(plays);
  if (!lead) return true;
  if (card.suit === lead) return true;
  return !hand.some((c) => isNum(c) && c.suit === lead);
}

export function legalCards(hand: Card[], plays: Play[]): Card[] {
  return hand.filter((c) => canPlay(c, hand, plays));
}

/**
 * 승자 판정.
 * 메두사가 있으면 역전 판정: 제우스·헤라클레스는 석화되고 가장 낮은 숫자가 이긴다
 * (같은 숫자면 기준 무늬, 그다음 먼저 낸 카드). 숫자가 없으면 나중에 낸 메두사가 이긴다.
 * 메두사가 없으면 제우스 > 먼저 낸 헤라클레스 > 기준 무늬 중 가장 높은 숫자 > 먼저 낸 헤르메스.
 */
export function judge(plays: Play[]): Judgement {
  if (plays.length === 0) throw new Error('낸 카드가 없어요');
  const cards = plays.map((p) => p.card);
  const nums = cards.map((c, i) => ({ c, i })).filter((x): x is { c: NumberCard; i: number } => isNum(x.c));
  const lead = leadSuit(plays);

  if (cards.some((c) => c.kind === 'medusa')) {
    if (nums.length) {
      const min = Math.min(...nums.map((x) => x.c.rank));
      const tied = nums.filter((x) => x.c.rank === min);
      const pick = tied.find((x) => x.c.suit === lead) ?? tied[0];
      return { winnerIndex: pick.i, mode: 'medusa' };
    }
    let last = -1;
    cards.forEach((c, i) => { if (c.kind === 'medusa') last = i; });
    return { winnerIndex: last, mode: 'medusa' };
  }

  const zeus = cards.findIndex((c) => c.kind === 'zeus');
  if (zeus >= 0) return { winnerIndex: zeus, mode: 'zeus' };

  const heracles = cards.findIndex((c) => c.kind === 'heracles');
  if (heracles >= 0) return { winnerIndex: heracles, mode: 'heracles' };

  if (nums.length) {
    const ofLead = nums.filter((x) => x.c.suit === lead);
    const best = ofLead.reduce((a, b) => (b.c.rank > a.c.rank ? b : a));
    return { winnerIndex: best.i, mode: 'normal' };
  }

  return { winnerIndex: 0, mode: 'hermes' }; // 모두 헤르메스: 먼저 낸 사람이 가져간다
}

/** 보너스와 페널티. 승리 선언 결과와 관계없이 항상 적용되고, 여러 개면 합산한다. */
export function turnBonuses(plays: Play[], j: Judgement): Bonus[] {
  const out: Bonus[] = [];
  const add = (player: string, name: Bonus['name'], points: number) => { if (points) out.push({ player, name, points }); };
  const cards = plays.map((p) => p.card);
  const count = (k: Card['kind']) => cards.filter((c) => c.kind === k).length;
  const winner = plays[j.winnerIndex];

  add(winner.player, '왕의 공물', cards.filter((c) => isNum(c) && c.rank === 13).length * 10);

  if (j.mode === 'medusa') {
    if (isNum(winner.card) && winner.card.rank === 1) add(winner.player, '페르세우스의 일격', 20);
    const lastMedusa = [...plays].reverse().find((p) => p.card.kind === 'medusa')!;
    add(lastMedusa.player, '석화의 시선', count('heracles') * 20);
    add(lastMedusa.player, '신들의 석상', count('zeus') * 40);
    add(lastMedusa.player, '거울의 저주', (count('medusa') - 1) * 20);
  }
  if (j.mode === 'heracles') add(winner.player, '영웅의 결투', (count('heracles') - 1) * 20);
  if (j.mode === 'zeus') add(winner.player, '아버지의 심판', count('heracles') * 30);
  if (j.mode === 'hermes') add(winner.player, '날개 꺾인 전령', -30);
  return out;
}

/** 승리 선언에 따른 기본 점수 */
export function baseScore(bid: number, won: number, round: number, missPenalty = 10): number {
  if (bid === 0) return won === 0 ? 10 * round : -10 * round;
  return bid === won ? 20 * won : -missPenalty * Math.abs(bid - won);
}
