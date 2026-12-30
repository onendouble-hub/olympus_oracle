import type { Card } from '@/game/types';

const SUIT: Record<string, string> = { heart: '♥', diamond: '♦', spade: '♠', club: '♣' };
const NAME: Record<string, string> = { zeus: '제우스', heracles: '헤라클레스', hermes: '헤르메스', medusa: '메두사' };
const SUIT_KO: Record<string, string> = { heart: '하트', diamond: '다이아', spade: '스페이드', club: '클로버' };

export const cardName = (c: Card) => (c.kind === 'num' ? `${SUIT[c.suit]}${c.rank}` : NAME[c.kind]);
export const suitLabel = (suit: string) => `${SUIT[suit]} ${SUIT_KO[suit]}`;
