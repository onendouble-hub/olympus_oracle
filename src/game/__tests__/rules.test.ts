import { describe, expect, it } from 'vitest';
import { baseScore, buildDeck, canPlay, judge, turnBonuses } from '../index';
import type { Card, Play, SpecialKind, Suit } from '../index';

let n = 0;
const num = (suit: Suit, rank: number): Card => ({ id: `t${n++}`, kind: 'num', suit, rank });
const sp = (kind: SpecialKind): Card => ({ id: `t${n++}`, kind });
const plays = (...cards: Card[]): Play[] => cards.map((card, i) => ({ player: String.fromCharCode(65 + i), card }));

describe('덱 구성', () => {
  it.each([
    [2, 61], [3, 61], [4, 64], [5, 64], [6, 68],
  ])('%i인 덱은 %i장', (players, total) => {
    expect(buildDeck(players)).toHaveLength(total);
  });
  it('6인이 10라운드를 해도 카드가 남는다', () => {
    expect(buildDeck(6).length).toBeGreaterThanOrEqual(60);
  });
});

describe('카드 내기', () => {
  it('기준 무늬가 있으면 따라 내야 한다', () => {
    const hand = [num('heart', 3), num('spade', 9)];
    const p = plays(num('heart', 10));
    expect(canPlay(hand[1], hand, p)).toBe(false);
    expect(canPlay(hand[0], hand, p)).toBe(true);
  });
  it('특수 카드는 언제든 낼 수 있다', () => {
    const hand = [num('heart', 3), sp('zeus')];
    expect(canPlay(hand[1], hand, plays(num('heart', 10)))).toBe(true);
  });
  it('특수 카드가 먼저 나오면 다음 숫자 카드가 기준 무늬', () => {
    const hand = [num('club', 3), num('spade', 9)];
    expect(canPlay(hand[1], hand, plays(sp('hermes'), num('club', 5)))).toBe(false);
  });
});

describe('일반 판정', () => {
  it('기준 무늬 중 가장 높은 숫자가 이긴다 (트럼프 없음)', () => {
    expect(judge(plays(num('heart', 5), num('spade', 13), num('heart', 9)))).toEqual({ winnerIndex: 2, mode: 'normal' });
  });
  it('제우스가 모두를 이긴다', () => {
    expect(judge(plays(sp('heracles'), sp('zeus'), num('heart', 13))).winnerIndex).toBe(1);
  });
  it('헤라클레스가 여러 장이면 먼저 낸 쪽이 이긴다', () => {
    expect(judge(plays(num('heart', 13), sp('heracles'), sp('heracles')))).toEqual({ winnerIndex: 1, mode: 'heracles' });
  });
  it('모두 헤르메스면 먼저 낸 헤르메스가 이긴다', () => {
    expect(judge(plays(sp('hermes'), sp('hermes')))).toEqual({ winnerIndex: 0, mode: 'hermes' });
  });
});

describe('메두사 역전 판정', () => {
  it('가장 낮은 숫자가 무늬와 상관없이 이긴다', () => {
    expect(judge(plays(num('heart', 9), sp('zeus'), num('club', 3), sp('medusa')))).toEqual({ winnerIndex: 2, mode: 'medusa' });
  });
  it('같은 숫자면 기준 무늬가 이긴다', () => {
    expect(judge(plays(num('club', 7), num('heart', 2), num('club', 2), sp('medusa'))).winnerIndex).toBe(2);
  });
  it('같은 숫자 중 기준 무늬가 없으면 먼저 낸 카드가 이긴다', () => {
    expect(judge(plays(num('club', 7), num('heart', 2), num('spade', 2), sp('medusa'))).winnerIndex).toBe(1);
  });
  it('숫자가 없으면 나중에 낸 메두사가 이긴다', () => {
    expect(judge(plays(sp('medusa'), sp('zeus'), sp('medusa'), sp('hermes'))).winnerIndex).toBe(2);
  });
});

describe('보너스', () => {
  it('룰 문서의 메두사 턴 예시', () => {
    // A 메두사, B ♥1, C 헤라클레스, D 제우스, E 메두사, F ♣13
    const p = plays(sp('medusa'), num('heart', 1), sp('heracles'), sp('zeus'), sp('medusa'), num('club', 13));
    const j = judge(p);
    expect(p[j.winnerIndex].player).toBe('B');
    const sum = (who: string) => turnBonuses(p, j).filter((b) => b.player === who).reduce((a, b) => a + b.points, 0);
    expect(sum('B')).toBe(30); // 페르세우스의 일격 20 + 왕의 공물 10
    expect(sum('E')).toBe(80); // 석화의 시선 20 + 신들의 석상 40 + 거울의 저주 20
    expect(sum('A')).toBe(0);
  });
  it('제우스가 헤라클레스 2장을 잡으면 아버지의 심판 +60', () => {
    const p = plays(num('diamond', 9), sp('heracles'), num('diamond', 13), sp('heracles'), sp('zeus'));
    const b = turnBonuses(p, judge(p));
    expect(b).toContainEqual({ player: 'E', name: '아버지의 심판', points: 60 });
    expect(b).toContainEqual({ player: 'E', name: '왕의 공물', points: 10 });
  });
  it('영웅의 결투', () => {
    const p = plays(sp('heracles'), sp('heracles'), sp('heracles'));
    expect(turnBonuses(p, judge(p))).toEqual([{ player: 'A', name: '영웅의 결투', points: 40 }]);
  });
  it('날개 꺾인 전령 -30', () => {
    const p = plays(sp('hermes'), sp('hermes'), sp('hermes'));
    expect(turnBonuses(p, judge(p))).toEqual([{ player: 'A', name: '날개 꺾인 전령', points: -30 }]);
  });
});

describe('기본 점수', () => {
  it('선언을 맞히면 승리당 +20', () => expect(baseScore(3, 3, 5)).toBe(60));
  it('틀리면 차이당 -10', () => expect(baseScore(3, 1, 5)).toBe(-20));
  it('0 선언 성공은 +10 × 라운드', () => expect(baseScore(0, 0, 7)).toBe(70));
  it('0 선언 실패는 -10 × 라운드', () => expect(baseScore(0, 2, 7)).toBe(-70));
});
