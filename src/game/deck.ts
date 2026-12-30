import type { Card, SpecialKind, Suit } from './types';

export const SUITS: Suit[] = ['spade', 'heart', 'diamond', 'club'];

/** 인원별 특수 카드 장수 (룰 확정본 기준, 서버 설정값으로 바꿀 수 있다) */
export const SPECIAL_COUNTS: Record<'small' | 'medium' | 'large', Record<SpecialKind, number>> = {
  small: { hermes: 3, heracles: 3, zeus: 1, medusa: 2 }, // 2~3인
  medium: { hermes: 4, heracles: 4, zeus: 1, medusa: 3 }, // 4~5인
  large: { hermes: 6, heracles: 6, zeus: 1, medusa: 3 }, // 6인
};

export function specialCountsFor(players: number): Record<SpecialKind, number> {
  if (players < 2 || players > 6) throw new Error(`인원은 2~6명이어야 해요 (${players}명)`);
  if (players <= 3) return SPECIAL_COUNTS.small;
  if (players <= 5) return SPECIAL_COUNTS.medium;
  return SPECIAL_COUNTS.large;
}

export function buildDeck(players: number): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (let rank = 1; rank <= 13; rank++) deck.push({ id: `${suit}-${rank}`, kind: 'num', suit, rank });
  }
  const counts = specialCountsFor(players);
  (Object.keys(counts) as SpecialKind[]).forEach((kind) => {
    for (let i = 1; i <= counts[kind]; i++) deck.push({ id: `${kind}-${i}`, kind });
  });
  return deck;
}

/** 시드를 주면 같은 순서가 나오는 난수 (mulberry32) */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: T[], rng: () => number): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
