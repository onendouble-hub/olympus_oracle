import type { Card } from '@/game/types';
import { DIGITS_5x7, LETTERS_3x5, PALETTE, SPECIAL_FRAME, SPECIAL_LABEL, SPRITES, SUIT_BIG, SUIT_SMALL } from './sprites';

type Ctx = CanvasRenderingContext2D;

/** 글자 지도를 픽셀로 찍는다. s는 한 칸의 크기 */
export function grid(x: Ctx, rows: string[], ox: number, oy: number, s: number, col: Record<string, string>) {
  rows.forEach((r, j) => [...r].forEach((ch, i) => {
    if (col[ch]) { x.fillStyle = col[ch]; x.fillRect(ox + i * s, oy + j * s, s, s); }
  }));
}

/** 캐릭터 둘레에 'o'(외곽선) 픽셀을 덧붙인 지도를 만든다 */
export function outlined(rows: string[], pal: Record<string, string>): string[] {
  const H = rows.length + 2, W = rows[0].length + 2;
  const at = (i: number, j: number) => (rows[j - 1] ?? '')[i - 1] ?? '.';
  const filled = (i: number, j: number) => { const ch = at(i, j); return ch !== '.' && !!pal[ch]; };
  const out: string[] = [];
  for (let j = 0; j < H; j++) {
    let r = '';
    for (let i = 0; i < W; i++) {
      const ch = at(i, j);
      if (pal[ch] && ch !== 'o') r += ch;
      else r += [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => filled(i + a, j + b)) ? 'o' : '.';
    }
    out.push(r);
  }
  return out;
}

/** 테이블 위에서 카드가 차지하는 크기 (화면 도트 단위) */
export const CARD_W = 32;
export const CARD_H = 44;
/** 카드 그림의 실제 해상도. 배경보다 2배 촘촘한 도트로 그린다. */
export const ART_W = 64;
export const ART_H = 88;

const isRed = (suit: string) => suit === 'heart' || suit === 'diamond';

/** 카드 한 장을 64×88 도트 그림으로 그린다. */
export function drawCard(x: Ctx, c: Card, ox = 0, oy = 0) {
  const W = ART_W, H = ART_H;
  const frame = (col: string) => {
    x.fillStyle = col;
    x.fillRect(ox + 5, oy + 5, W - 10, 1); x.fillRect(ox + 5, oy + H - 6, W - 10, 1);
    x.fillRect(ox + 5, oy + 5, 1, H - 10); x.fillRect(ox + W - 6, oy + 5, 1, H - 10);
  };
  if (c.kind === 'num') {
    const ink = isRed(c.suit) ? '#D63A2F' : '#1B1C3A';
    x.fillStyle = '#1B1C3A'; x.fillRect(ox, oy, W, H);
    x.fillStyle = '#FFF6DA'; x.fillRect(ox + 2, oy + 2, W - 4, H - 4);
    frame('#EADBB0');
    const str = String(c.rank), dw = str.length * 15 + (str.length - 1) * 3;
    [...str].forEach((d, k) => grid(x, DIGITS_5x7[d], ox + Math.round((W - dw) / 2) + k * 18, oy + 16, 3, { a: ink }));
    // 왼쪽 위 모서리 표시: 손패가 겹쳐 놓여도 숫자와 무늬를 알아볼 수 있게
    [...str].forEach((d, k) => grid(x, DIGITS_5x7[d], ox + 7 + k * 6, oy + 7, 1, { a: ink }));
    grid(x, SUIT_SMALL[c.suit], ox + 7, oy + 16, 1, { a: ink });
    const m = SUIT_BIG[c.suit];
    grid(x, m, ox + Math.round((W - 26) / 2), oy + 44 + Math.round((26 - m.length * 2) / 2), 2, { a: ink });
  } else {
    const [bg, edge, line] = SPECIAL_FRAME[c.kind];
    x.fillStyle = edge; x.fillRect(ox, oy, W, H);
    x.fillStyle = bg; x.fillRect(ox + 2, oy + 2, W - 4, H - 4);
    frame(line);
    const { word, color } = SPECIAL_LABEL[c.kind], ww = word.length * 6 + (word.length - 1);
    [...word].forEach((ch, k) => grid(x, LETTERS_3x5[ch], ox + Math.round((W - ww) / 2) + k * 7, oy + 9, 2, { 1: color }));
    const pal = PALETTE[c.kind], rows = outlined(SPRITES[c.kind], pal);
    // 상반신을 카드 아래쪽에 붙여 그린다 (그림 1픽셀 = 1칸, 아래는 테두리 안쪽에서 잘린 것처럼)
    grid(x, rows, ox + Math.round((W - rows[0].length) / 2), oy + H - 4 - rows.length, 1, pal);
  }
}

const cache = new Map<string, HTMLCanvasElement>();

/** 64×88 카드 그림을 캔버스로 만들어 재사용한다 (브라우저 전용) */
export function cardCanvas(c: Card, stone = false): HTMLCanvasElement {
  const key = (c.kind === 'num' ? `${c.suit}${c.rank}` : c.kind) + (stone ? ':stone' : '');
  const hit = cache.get(key);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = ART_W; cv.height = ART_H;
  const x = cv.getContext('2d')!;
  drawCard(x, c);
  if (stone) {
    const d = x.getImageData(0, 0, ART_W, ART_H);
    for (let i = 0; i < d.data.length; i += 4) {
      const l = Math.round((d.data[i] * 0.3 + d.data[i + 1] * 0.59 + d.data[i + 2] * 0.11) * 0.8);
      d.data[i] = d.data[i + 1] = d.data[i + 2] = l;
    }
    x.putImageData(d, 0, 0);
  }
  cache.set(key, cv);
  return cv;
}
