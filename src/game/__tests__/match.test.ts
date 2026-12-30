import { describe, expect, it } from 'vitest';
import { TIMING, bid, nextWakeAt, play, startMatch, tick, viewFor } from '../match';
import { currentPlayer } from '../engine';
import { legalCards } from '../rules';
import type { Player } from '../types';

const players: Player[] = [
  { id: 'a', name: '하늘', isAI: false },
  { id: 'b', name: '도윤', isAI: false },
  { id: 'x', name: '아테나', isAI: true, persona: 'athena' },
];
const AUTO = new Set(['x']);

function setup(anonymous = false) {
  const m = startMatch(players, { anonymous, now: 0, seed: 42, rng: () => 0.5 });
  return m;
}

describe('게임 진행기', () => {
  it('라운드 안내 뒤 AI가 먼저 선언하고, 사람은 마감까지 기다린다', () => {
    const m = setup();
    expect(m.game.phase).toBe('bidding');
    expect(tick(m, TIMING.intro - 1, AUTO)).toBe(false);
    const aiTime = nextWakeAt(m, AUTO)!;
    expect(aiTime).toBeGreaterThan(TIMING.intro);
    tick(m, aiTime, AUTO);
    expect(m.game.bids.x).not.toBeNull();
    expect(m.game.bids.a).toBeNull();
  });

  it('마감이 지나면 선언하지 않은 사람 대신 선언한다', () => {
    const m = setup();
    bid(m, 'a', 1, 100);
    tick(m, m.deadline! + TIMING.grace, AUTO);
    expect(m.game.bids.b).not.toBeNull();
    expect(m.game.phase).toBe('playing');
  });

  it('잘못된 선언과 차례가 아닌 카드는 거절한다', () => {
    const m = setup();
    expect(bid(m, 'a', 5, 0).ok).toBe(false);
    expect(bid(m, 'zz', 0, 0).ok).toBe(false);
    bid(m, 'a', 0, 0);
    expect(bid(m, 'a', 1, 0).ok).toBe(false);
    bid(m, 'b', 0, 0);
    tick(m, 10_000, AUTO);
    const cur = currentPlayer(m.game)!;
    const other = players.find((p) => p.id !== cur.id && !p.isAI)!;
    expect(play(m, other.id, m.game.hands[other.id][0].id, 10_000).ok).toBe(false);
  });

  it('사람이 아무것도 안 해도 시간만으로 10라운드가 끝난다', () => {
    const m = setup();
    let t = 0;
    for (let i = 0; i < 2000 && m.game.phase !== 'gameOver'; i++) {
      const next = nextWakeAt(m, AUTO);
      expect(next).not.toBeNull();
      t = Math.max(t, next!);
      tick(m, t, AUTO);
    }
    expect(m.game.phase).toBe('gameOver');
    expect(m.game.history).toHaveLength(10);
    expect(nextWakeAt(m, AUTO)).toBeNull();
  });

  it('사람이 직접 내면 바로 다음 차례로 넘어간다', () => {
    const m = setup();
    bid(m, 'a', 0, 0); bid(m, 'b', 0, 0);
    tick(m, 5_000, AUTO);
    let guard = 0;
    while (m.game.phase === 'playing' && guard++ < 10) {
      const cur = currentPlayer(m.game)!;
      if (AUTO.has(cur.id)) { tick(m, nextWakeAt(m, AUTO)!, AUTO); continue; }
      const card = legalCards(m.game.hands[cur.id], m.game.currentPlays)[0];
      expect(play(m, cur.id, card.id, 6_000).ok).toBe(true);
    }
    expect(m.game.phase).toBe('turnEnd');
    expect(m.stepAt).not.toBeNull();
  });
});

describe('플레이어별 화면 데이터', () => {
  it('다른 사람 손패, 공개 전 선언, 셔플 시드를 숨긴다', () => {
    const m = setup();
    bid(m, 'b', 1, 0);
    const v = viewFor(m, 'a', 50);
    expect(v.game.hands.a).toHaveLength(1);
    expect(v.game.hands.b).toEqual([]);
    expect(v.game.bids.b).toBeNull();
    expect(v.bidDone).toEqual(['b']);
    expect(v.game.seed).toBe(0);
    expect(v.serverNow).toBe(50);
  });

  it('익명 모드에서는 끝날 때까지 다른 사람의 실명과 AI 여부를 숨긴다', () => {
    const m = setup(true);
    const v = viewFor(m, 'a', 0);
    const x = v.game.players.find((p) => p.id === 'x')!;
    expect(x.isAI).toBe(false);
    expect(x.name).toBe(x.alias);
    expect(x.persona).toBeUndefined();
    expect(v.game.players.find((p) => p.id === 'a')!.name).toBe('하늘');
  });
});
