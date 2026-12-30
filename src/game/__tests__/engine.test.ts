import { describe, expect, it } from 'vitest';
import { advance, aiBid, aiPlay, createGame, createRng, currentPlayer, playCard, submitBid } from '../index';
import type { GameState, Persona, Player } from '../index';

const personas: Persona[] = ['athena', 'ares', 'dionysus', 'apollo', 'athena', 'ares'];
const bots = (count: number): Player[] =>
  Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `봇${i}`, isAI: true, persona: personas[i] }));

/** AI끼리 한 게임을 끝까지 진행한다. */
function playOut(count: number, seed: number): GameState {
  const rng = createRng(seed);
  let s = createGame({ players: bots(count), seed });
  let guard = 0;
  while (s.phase !== 'gameOver') {
    if (++guard > 5000) throw new Error('게임이 끝나지 않아요');
    if (s.phase === 'bidding') {
      for (const p of s.players) s = submitBid(s, p.id, aiBid(s, p.id, rng));
    } else if (s.phase === 'playing') {
      const p = currentPlayer(s)!;
      s = playCard(s, p.id, aiPlay(s, p.id, rng));
    } else {
      if (s.phase === 'turnEnd') {
        expect(s.lastTurn!.plays).toHaveLength(count);
      }
      s = advance(s);
    }
  }
  return s;
}

describe('게임 진행', () => {
  it.each([2, 3, 4, 5, 6])('%i인 게임이 10라운드까지 끝난다', (count) => {
    const s = playOut(count, 1234 + count);
    expect(s.round).toBe(10);
    expect(s.history).toHaveLength(10);
    s.history.forEach((round, i) => {
      const wins = round.reduce((a, r) => a + r.won, 0);
      expect(wins).toBe(i + 1); // 라운드 n의 승리 수 합은 n
    });
    const total = (id: string) => s.history.reduce((a, r) => a + r.find((x) => x.player === id)!.total, 0);
    s.players.forEach((p) => expect(s.scores[p.id]).toBe(total(p.id)));
  });

  it('n라운드에는 각자 n장을 받는다', () => {
    const s = createGame({ players: bots(4), seed: 7 });
    expect(s.round).toBe(1);
    s.players.forEach((p) => expect(s.hands[p.id]).toHaveLength(1));
  });

  it('차례가 아닌 사람은 카드를 낼 수 없다', () => {
    let s = createGame({ players: bots(3), seed: 9 });
    for (const p of s.players) s = submitBid(s, p.id, 0);
    const notNow = s.players.find((p) => p.id !== currentPlayer(s)!.id)!;
    expect(() => playCard(s, notNow.id, s.hands[notNow.id][0].id)).toThrow();
  });

  it('익명 모드에서는 가명이 붙는다', () => {
    const s = createGame({ players: bots(4), seed: 3, anonymous: true });
    expect(new Set(s.players.map((p) => p.alias)).size).toBe(4);
  });
});
