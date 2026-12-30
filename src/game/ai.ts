import { currentPlayer } from './engine';
import { judge, legalCards } from './rules';
import type { Card, GameState, Persona, PlayerId } from './types';

export const PERSONAS: Record<Persona, { name: string; trait: string }> = {
  athena: { name: '아테나', trait: '신중함 · 보수적으로 선언하고 정확히 맞히는 데 집중' },
  ares: { name: '아레스', trait: '공격적 · 높게 선언하고 특수 카드로 보너스를 노림' },
  dionysus: { name: '디오니소스', trait: '변덕 · 가끔 예측하기 어려운 수를 둠' },
  apollo: { name: '아폴론', trait: '균형 · 무난하고 평균적인 플레이' },
};

/** 카드의 대략적인 힘. 버릴 카드나 이길 카드를 고를 때 쓴다. */
export function strength(c: Card): number {
  switch (c.kind) {
    case 'zeus': return 100;
    case 'heracles': return 90;
    case 'medusa': return 40;
    case 'hermes': return 0;
    default: return c.rank * 5;
  }
}

/** 손패로 이길 수 있을 것 같은 턴 수를 어림한다. */
function expectedWins(hand: Card[], players: number): number {
  const crowd = Math.max(0, players - 3) * 0.04;
  return hand.reduce((sum, c) => {
    switch (c.kind) {
      case 'zeus': return sum + 0.95;
      case 'heracles': return sum + 0.65 - crowd;
      case 'medusa': return sum + 0.3;
      case 'hermes': return sum;
      default: return sum + (c.rank >= 12 ? 0.45 : c.rank >= 9 ? 0.22 : c.rank <= 2 ? 0.12 : 0.05) - crowd / 2;
    }
  }, 0);
}

export function aiBid(s: GameState, player: PlayerId, rng: () => number = Math.random): number {
  const p = s.players.find((x) => x.id === player)!;
  let bid = Math.round(expectedWins(s.hands[player], s.players.length));
  if (p.persona === 'ares' && rng() < 0.6) bid += 1;
  if (p.persona === 'athena') bid = Math.floor(expectedWins(s.hands[player], s.players.length));
  if (p.persona === 'dionysus' && rng() < 0.3) bid += rng() < 0.5 ? -1 : 1;
  return Math.max(0, Math.min(s.round, bid));
}

/** 낼 카드를 고른다. 승리가 더 필요하면 이길 수 있는 가장 약한 카드, 아니면 질 카드를 낸다. */
export function aiPlay(s: GameState, player: PlayerId, rng: () => number = Math.random): string {
  const me = currentPlayer(s);
  if (!me || me.id !== player) throw new Error('AI의 차례가 아니에요');
  const hand = s.hands[player];
  const legal = legalCards(hand, s.currentPlays);
  const p = s.players.find((x) => x.id === player)!;
  if (p.persona === 'dionysus' && rng() < 0.2) return legal[Math.floor(rng() * legal.length)].id;

  const need = (s.bids[player] ?? 0) - s.won[player];
  const winsNow = (c: Card) => {
    const plays = [...s.currentPlays, { player, card: c }];
    return judge(plays).winnerIndex === plays.length - 1;
  };
  const byStrength = [...legal].sort((a, b) => strength(a) - strength(b));
  const winners = byStrength.filter(winsNow);
  const losers = byStrength.filter((c) => !winsNow(c));

  if (need > 0) {
    if (winners.length) return winners[0].id;
    return byStrength[0].id; // 이길 수 없으면 가장 약한 카드를 버린다
  }
  if (losers.length) return losers[losers.length - 1].id; // 지면서 위험한 카드부터 털어 낸다
  return byStrength[0].id;
}
