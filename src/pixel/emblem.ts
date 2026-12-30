import type { Suit } from '@/game/types';
import { grid } from './draw';
import { SUIT_BIG } from './sprites';

/**
 * 테이블 가운데 위의 기준 무늬 자리: 금빛 날개 두 쪽 사이의 빈 판.
 * 첫 카드가 나와 기준 무늬가 정해지면 판 안을 무늬로 채운다.
 * 'd'/'D' 칸이 비어 있는 홈이고, 채워지면 상아색 바탕 위에 무늬를 찍는다.
 */
export const EMBLEM: string[] = [
  '........................ooooo........................',
  '..o....................obbbbbo....................o..',
  '.ogoo..................obwrrbo..................oogo.',
  'oggggooooooooooooooooooobrrrboooooooooooooooooooggggo',
  '.oGggggggggggggKKbbbbbbbbrrrbbbbbbbbKKggggggggggggGo.',
  '..oGGggggggggggKKbiiiiiiiiiiiiiiiiibKKggggggggggGGo..',
  '...ogggGGGGGGGGKKbiDDDDDDDDDDDDDDDibKKGGGGGGGGgggo...',
  '..oggggggggggggKKbiDddddddddddddddibKKggggggggggggo..',
  '...oGGGggggggggKKbiDddddddddddddddibKKggggggggGGGo...',
  '....oooGGGGGGGGKKbiDddddddddddddddibKKGGGGGGGGooo....',
  '.....ogggggggggKKbiDddddddddddddddibKKgggggggggo.....',
  '....oggggggggggKKbiDddddddddddddddibKKggggggggggo....',
  '.....oGGGGGGGGGKKbiDddddddddddddddibKKGGGGGGGGGo.....',
  '......oogggggggKKbiDddddddddddddddibKKgggggggoo......',
  '......oggggggggKKbiDddddddddddddddibKKggggggggo......',
  '.......oGGGGGGGKKbiDddddddddddddddibKKGGGGGGGo.......',
  '........oooggggKKbiDddddddddddddddibKKggggooo........',
  '.........ogggggKKbiDddddddddddddddibKKgggggo.........',
  '..........oGGGGKKbiDddddddddddddddibKKGGGGo..........',
  '...........oooooobiDddddddddddddddiboooooo...........',
  '................obIIIIIIIIIIIIIIIIIbo................',
  '................obbbbbbbbbbbbbbbbbbbo................',
  '.................ooooooooooooooooooo.................',
];

export const EMBLEM_W = EMBLEM[0].length;
export const EMBLEM_H = EMBLEM.length;

const PAL: Record<string, string> = {
  g: '#FFD447', G: '#C99A12', K: '#8A5A00', b: '#1B1C3A', i: '#FFF6DA', I: '#EADBB0',
  d: '#2A2C5C', D: '#1B1C3A', r: '#D63A2F', w: '#FFB0A8', o: '#0F1030',
};
const FILLED: Record<string, string> = { ...PAL, d: '#FFF6DA', D: '#FFF6DA' };
const INK: Record<Suit, string> = { heart: '#D63A2F', diamond: '#D63A2F', spade: '#1B1C3A', club: '#1B1C3A' };

/** 빈 홈의 범위 (EMBLEM 안 좌표) */
export const EMBLEM_SLOT = (() => {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  EMBLEM.forEach((r, j) => [...r].forEach((ch, i) => {
    if (ch === 'd' || ch === 'D') { x0 = Math.min(x0, i); y0 = Math.min(y0, j); x1 = Math.max(x1, i); y1 = Math.max(y1, j); }
  }));
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
})();

const cache = new Map<string, HTMLCanvasElement>();
const make = (w: number, h: number) => {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  return cv;
};

/** 날개와 판. filled 이면 홈을 상아색으로 채운다 (무늬는 suitCanvas 로 따로 얹는다). */
export function emblemCanvas(filled: boolean): HTMLCanvasElement {
  const key = filled ? 'filled' : 'empty';
  const hit = cache.get(key);
  if (hit) return hit;
  const cv = make(EMBLEM_W, EMBLEM_H);
  grid(cv.getContext('2d')!, EMBLEM, 0, 0, 1, filled ? FILLED : PAL);
  cache.set(key, cv);
  return cv;
}

/** 홈 크기에 맞춘 무늬 그림 (홈 크기와 같은 캔버스, 가운데 정렬) */
export function suitCanvas(suit: Suit): HTMLCanvasElement {
  const hit = cache.get(suit);
  if (hit) return hit;
  const { w, h } = EMBLEM_SLOT;
  const cv = make(w, h);
  const m = SUIT_BIG[suit];
  grid(cv.getContext('2d')!, m, Math.floor((w - m[0].length) / 2), Math.floor((h - m.length) / 2), 1, { a: INK[suit] });
  cache.set(suit, cv);
  return cv;
}
