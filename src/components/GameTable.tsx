'use client';

import { useEffect, useRef } from 'react';
import { leadSuit } from '@/game/rules';
import { EMBLEM_H, EMBLEM_SLOT, EMBLEM_W, emblemCanvas, suitCanvas } from '@/pixel/emblem';
import type { Play, PlayerId, TurnResult } from '@/game/types';
import { ART_H, ART_W, CARD_H, CARD_W, cardCanvas, grid } from '@/pixel/draw';
import { suitLabel } from './cardName';
import { sfx } from '@/audio/sfx';

export interface Seat {
  id: PlayerId;
  name: string;
  isMe: boolean;
}

interface Props {
  seats: Seat[];
  plays: Play[];
  result: TurnResult | null;
  myTurn: boolean;
  timeLeft: number | null;
  /** 남은 시간이 적은데 아직 카드를 고르지 않았을 때 */
  hurry?: boolean;
}

/** 다른 플레이어 수에 따른 테이블 자리 (0~2 뒷줄, 3·5 앞줄 양옆, 4는 나) */
const OTHER_SLOTS: Record<number, number[]> = { 1: [1], 2: [0, 2], 3: [0, 1, 2], 4: [3, 0, 2, 5], 5: [3, 0, 1, 2, 5] };

const STONE = ['#4A4760', '#514D69', '#45425A', '#4E4A63'];
const STONE_D = ['#2F2D42', '#34324A', '#2B293D', '#323047'];
const EYE = ['...aaaaaa...', '.aawwwwwwaa.', 'awwwwddwwwwa', 'awwwwddwwwwa', '.aawwwwwwaa.', '...aaaaaa...'];

const hash = (x: number, y: number) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const step = (t: number, n: number) => Math.floor(Math.max(0, Math.min(1, t)) * n) / n;

interface Particle { x: number; y: number; vx: number; vy: number; c: string; life: number }
interface Ring { x: number; y: number; t: number; r: number; col: string }
interface Fx {
  result: TurnResult; t0: number; fired: Set<string>;
  /** 번개 줄기들 (각각 점 목록) */
  bolt: number[][][];
  rings: Ring[];
  /** 바닥 균열 (헤라클레스) */
  cracks: number[][][];
  /** 돌이 된 카드의 금 (카드 그림 좌표) */
  stoneCracks: Map<number, number[][][]>;
  winds: { y: number; len: number; speed: number; phase: number }[];
  windT: number;
}

/**
 * 2.5D 게임 테이블. 배경은 작은 도트 그림(BW×BH)을 정수 배율(SC)로 키우고,
 * 카드는 배경보다 2배 촘촘한 도트(64×88)로 그려서 숫자와 무늬가 잘 보이게 한다.
 * 그래서 캔버스는 배경 해상도의 2배로 만들고, 배경과 연출은 2배로 키워 그린다.
 * 바깥은 어두운 돌바닥, 가운데는 가장자리를 거칠게 깎은 돌 테이블이다.
 */
export function GameTable({ seats, plays, result, myTurn, timeLeft, hurry = false }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const props = useRef({ seats, plays, result, myTurn, timeLeft, hurry });
  props.current = { seats, plays, result, myTurn, timeLeft, hurry };

  useEffect(() => {
    const el = wrap.current!, cv = canvasRef.current!, ctx = cv.getContext('2d')!;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    let BW = 180, BH = 150, SC = 2, OX = 0, raf = 0;
    let EMS = 3; // 기준 무늬 장식의 배율 (캔버스 픽셀 기준)
    let leadShown: string | null = null, leadAt = 0;
    /** 떠오른 카드의 실제 위쪽 끝 (뒷줄 이름표를 같이 올린다) */
    const liftTop = new Map<PlayerId, number>();
    let slots: number[][] = [];
    let fx: Fx | null = null;
    let parts: Particle[] = [];
    let sx = 0, sy = 0;
    const seen = new Map<string, number>();
    const now = () => performance.now() / 1000;

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      const fit = Math.min(Math.floor(w / 180), Math.floor(h / 150));
      SC = fit >= 2 ? fit - (fit % 2) : 1; // 카드 도트가 화면 픽셀과 딱 맞도록 짝수 배율을 쓴다
      BW = Math.floor(w / SC); BH = Math.floor(h / SC);
      cv.width = BW * 2; cv.height = BH * 2;
      cv.style.width = `${BW * SC}px`; cv.style.height = `${BH * SC}px`;
      OX = Math.floor((w - BW * SC) / 2); cv.style.left = `${OX}px`;
      const cx = Math.floor(BW / 2), gap = Math.min(84, 48 + Math.round((BW - 180) / 5));
      // 가운데 위 기준 무늬 장식 아래로 뒷줄을 내린다. 공간이 모자라면 장식을 줄인다.
      const defBy = Math.round(BH * 0.3 - CARD_H / 2) + 4, defFy = Math.round(BH * 0.7 - CARD_H / 2) - 2;
      let by = defBy, fy = defFy;
      for (const s of [3, 2, 1]) {
        EMS = s;
        const bottom = 2 + Math.ceil((EMBLEM_H * s) / 2);
        by = Math.max(defBy, bottom + 11);
        fy = Math.max(defFy, by + CARD_H + 4);
        if (fy + CARD_H + 10 <= BH) break;
      }
      slots = [[cx - 16 - gap, by], [cx - 16, by], [cx - 16 + gap, by], [cx - 16 - gap, fy], [cx - 16, fy], [cx - 16 + gap, fy]];
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el); resize();

    const rect = (x: number, y: number, w: number, h: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
    const tiles = (pal: string[], hi: string, lo: string) => {
      const TW = 24, TH = 16;
      for (let r = 0; r * TH < BH; r++) {
        const off = r % 2 ? TW / 2 : 0;
        for (let c = -1; c * TW < BW; c++) {
          const x = c * TW + off, y = r * TH, v = hash(c + 50, r + 50);
          rect(x + 1, y + 1, TW - 1, TH - 1, pal[Math.floor(v * pal.length)]);
          rect(x + 1, y + 1, TW - 1, 1, hi); rect(x + 1, y + TH - 1, TW - 1, 1, lo);
          if (v > 0.72) { const px = x + 4 + (Math.floor(v * 13) % 14), py = y + 5 + (Math.floor(v * 7) % 6); rect(px, py, 3, 1, lo); rect(px + 2, py + 1, 2, 1, lo); }
          if (v < 0.12) rect(x + 3 + (Math.floor(v * 90) % 16), y + 4 + (Math.floor(v * 50) % 8), 2, 2, hi);
        }
      }
    };
    const slab = (inset: number, dx: number, dy: number) => {
      const jag = (k: number, side: number) => Math.floor(hash(k + side * 97, side * 31 + 7) * 4);
      const L = 6 + inset, T = 6 + inset, R = BW - 6 - inset, B = BH - 6 - inset, C = 5, p = new Path2D();
      p.moveTo(L + dx, T + jag(0, 0) + dy);
      for (let x = L; x < R; x += C) { const y = T + jag((x / C) | 0, 0); p.lineTo(x + dx, y + dy); p.lineTo(Math.min(R, x + C) + dx, y + dy); }
      for (let y = T; y < B; y += C) { const x = R - jag((y / C) | 0, 1); p.lineTo(x + dx, y + dy); p.lineTo(x + dx, Math.min(B, y + C) + dy); }
      for (let x = R; x > L; x -= C) { const y = B - jag((x / C) | 0, 2); p.lineTo(x + dx, y + dy); p.lineTo(Math.max(L, x - C) + dx, y + dy); }
      for (let y = B; y > T; y -= C) { const x = L + jag((y / C) | 0, 3); p.lineTo(x + dx, y + dy); p.lineTo(x + dx, Math.max(T, y - C) + dy); }
      p.closePath();
      return p;
    };
    const drawRoom = (tint: boolean) => {
      rect(0, 0, BW, BH, '#1E1C2C');
      tiles(STONE_D, '#3A3850', '#25233A');
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill(slab(0, 3, 5));
      ctx.fillStyle = '#2A283B'; ctx.fill(slab(0, 0, 3));
      ctx.fillStyle = '#77738F'; ctx.fill(slab(0, 0, 0));
      ctx.save(); ctx.clip(slab(2, 0, 0)); tiles(STONE, '#5E5A78', '#3C3950'); ctx.restore();
      if (tint) { ctx.fillStyle = 'rgba(20,110,60,0.38)'; ctx.fillRect(0, 0, BW, BH); }
    };
    const line = (x0: number, y0: number, x1: number, y1: number, w: number, col: string) => {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let i = 0; i <= n; i++) { const t = n ? i / n : 0; rect(Math.round(x0 + (x1 - x0) * t - w / 2), Math.round(y0 + (y1 - y0) * t), w, 1, col); }
    };
    const burst = (x: number, y: number, cols: string[], n: number) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = 30 + Math.random() * 50;
        parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, c: cols[i % cols.length], life: 0.9 });
      }
    };
    const rotCache = new WeakMap<HTMLCanvasElement, HTMLCanvasElement[]>();
    const rotated = (src: HTMLCanvasElement, q: number) => {
      const arr = rotCache.get(src) ?? []; rotCache.set(src, arr);
      if (arr[q]) return arr[q];
      const r = document.createElement('canvas'), sw = q % 2 ? src.height : src.width, sh = q % 2 ? src.width : src.height;
      r.width = sw; r.height = sh;
      const x = r.getContext('2d')!; x.translate(sw / 2, sh / 2); x.rotate((q * Math.PI) / 2); x.drawImage(src, -src.width / 2, -src.height / 2);
      return (arr[q] = r);
    };
    /** 위에서 아래로 내리치는 번개: 굵은 줄기 하나와 잔가지 둘 */
    const makeBolt = (x0: number, y0: number, x1: number, y1: number, power: number) => {
      const n = 7, main: number[][] = [[x0, y0]];
      for (let i = 1; i <= n; i++) {
        const k = i / n;
        main.push([Math.round(x0 + (x1 - x0) * k + (i < n ? (Math.random() - 0.5) * 14 * power : 0)), Math.round(y0 + (y1 - y0) * k)]);
      }
      const out = [main];
      for (const at of [2, 4]) {
        const [bx, by2] = main[at], dir = Math.random() < 0.5 ? -1 : 1, br: number[][] = [[bx, by2]];
        for (let i = 1; i <= 3; i++) br.push([bx + dir * i * (4 + Math.random() * 3), by2 + i * (4 + Math.random() * 3)]);
        out.push(br);
      }
      return out;
    };
    /** 카드 가장자리에서 튀는 짧은 전기 */
    const crackle = (x: number, y: number, n: number) => Array.from({ length: n }, () => {
      const side = Math.floor(Math.random() * 4);
      const sx0 = side === 0 ? x : side === 1 ? x + CARD_W : x + Math.random() * CARD_W;
      const sy0 = side === 2 ? y : side === 3 ? y + CARD_H : y + Math.random() * CARD_H;
      const ox = side === 0 ? -1 : side === 1 ? 1 : 0, oy = side === 2 ? -1 : side === 3 ? 1 : 0;
      const pts = [[sx0, sy0]];
      for (let i = 1; i <= 3; i++) pts.push([sx0 + ox * i * 3 + (Math.random() - 0.5) * 4, sy0 + oy * i * 3 + (Math.random() - 0.5) * 4]);
      return pts;
    });
    /** 내리찍은 자리에서 퍼지는 바닥 균열 */
    const floorCracks = (x: number, y: number) => Array.from({ length: 9 }, (_, i) => {
      const a = (i / 9) * Math.PI * 2 + Math.random() * 0.4, len = 26 + Math.random() * 24, pts = [[x, y]];
      for (let k = 1; k <= 5; k++) {
        const r = (len * k) / 5, j = (Math.random() - 0.5) * 0.7;
        pts.push([Math.round(x + Math.cos(a + j) * r), Math.round(y + Math.sin(a + j) * r * 0.55)]);
      }
      return pts;
    });
    /** 돌이 된 카드 위의 금 (64×88 카드 그림 좌표) */
    const stoneCracks = () => Array.from({ length: 3 }, () => {
      let x = 8 + Math.random() * 48, y = 6 + Math.random() * 30;
      const pts = [[Math.round(x), Math.round(y)]];
      for (let k = 0; k < 4; k++) { x += (Math.random() - 0.5) * 16; y += 6 + Math.random() * 10; pts.push([Math.round(Math.max(3, Math.min(60, x))), Math.round(Math.min(84, y))]); }
      return pts;
    });
    /** 카드를 옆으로 빠르게 날려 보낸다 (헤르메스). k 는 도망치기 시작한 뒤 지난 시간 */
    const flee = (c: { x: number; y: number; alpha: number; ghosts: { x: number; y: number; a: number }[] }, T: number, i: number) => {
      if (T <= 0) return;
      const mid = BW / 2 - CARD_W / 2, dir = c.x < mid - 8 ? -1 : c.x > mid + 8 ? 1 : i % 2 ? 1 : -1;
      const at = (k: number) => { const q = Math.max(0, Math.min(1, k)); return { x: c.x + dir * q * q * (BW * 0.8), y: c.y - Math.sin(q * Math.PI) * 6 - q * 4 }; };
      const k = T / 0.55;
      if (T < 0.12) { c.x += Math.floor(T * 50) % 2 ? 1 : -1; return; } // 움찔
      const now2 = at(k - 0.22);
      c.ghosts = [0.12, 0.08, 0.04].map((d, n) => ({ ...at(k - 0.22 - d), a: 0.35 - n * 0.1 }));
      c.x = now2.x; c.y = now2.y;
      if (k > 1.25) { c.alpha = 0; c.ghosts = []; }
      if (Math.random() < 0.35 && k < 1) parts.push({ x: c.x + CARD_W / 2 - dir * 16, y: c.y + Math.random() * CARD_H, vx: -dir * 30, vy: -20, c: '#FFFFFF', life: 0.5 });
    };
    const slotOf = (id: PlayerId) => {
      const { seats: ss } = props.current;
      const others = ss.filter((s) => !s.isMe);
      const me = ss.find((s) => s.isMe);
      if (me && me.id === id) return 4;
      const map = OTHER_SLOTS[others.length] ?? [0, 1, 2, 3, 5];
      return map[others.findIndex((s) => s.id === id)] ?? 1;
    };

    const frame = () => {
      const { plays: ps, result: res, myTurn: mine, seats: ss, timeLeft: tl } = props.current;
      const t = now();
      if (res && (!fx || fx.result !== res)) {
        fx = { result: res, t0: reduce.matches ? t - 5 : t, fired: new Set(), bolt: [], rings: [], cracks: [], stoneCracks: new Map(), winds: [], windT: -1 };
        parts = [];
      }
      if (!res) fx = null;
      const shown = res ? res.plays : ps;

      // 카드 위치와 연출 상태 계산
      type Ghost = { x: number; y: number; a: number };
      type Draw = {
        c: HTMLCanvasElement; x: number; y: number; lift: number; alpha: number; q: number; stone: number;
        halo: boolean; slot: number; id: PlayerId; flash: number; dim: number; ghosts: Ghost[]; idx: number;
        /** 거울처럼 번쩍이는 빛줄기 진행도 (0~1, 0이면 없음) */
        glint: number;
      };
      const cards: Draw[] = shown.map((p, idx) => {
        const slot = slotOf(p.player), [hx, hy] = slots[slot];
        if (!seen.has(p.card.id)) { seen.set(p.card.id, t); if (!res) sfx.cardPlace(); }
        const k = step((t - seen.get(p.card.id)!) / 0.25, 5);
        const fromY = slot === 4 ? BH + 10 : -CARD_H - 10;
        return {
          c: cardCanvas(p.card), x: hx, y: reduce.matches ? hy : fromY + (hy - fromY) * k, lift: 0, alpha: 1, q: 0, stone: 0,
          halo: false, slot, id: p.player, flash: 0, dim: 0, ghosts: [], idx, glint: 0,
        };
      });
      sx = sy = 0;
      let tint = false;
      let dark = 0; // 제우스가 내리치기 전 어두워지는 정도
      let glow: { x: number; y: number; T: number } | null = null; // 1등 카드 뒤의 빛
      const beams: number[][] = []; // 메두사 시선 [x0, y0, x1, y1]
      const arcs: number[][][] = []; // 제우스 카드 둘레의 전기
      const shake = (amp: number) => { if (!reduce.matches && amp > 0) { sx = Math.round((Math.random() - 0.5) * amp); sy = Math.round((Math.random() - 0.5) * amp * 0.7); } };
      const center = (d: Draw) => [d.x + CARD_W / 2, d.y + CARD_H / 2];

      if (fx) {
        const T = t - fx.t0 - 0.2, { judgement } = fx.result, W = cards[judgement.winnerIndex];
        const mode = judgement.mode;
        const kinds = fx.result.plays.map((p) => p.card.kind);
        const [wx, wy] = center(W);
        const once = (key: string, run: () => void) => { if (!fx!.fired.has(key)) { fx!.fired.add(key); run(); } };
        // 효과음: 움직임 줄이기를 켠 경우(연출을 건너뛰고 마지막 장면만 보여 줄 때)는 한꺼번에 울리지 않게 끈다
        const sound = (key: string, play: () => void) => once(`snd:${key}`, () => { if (!reduce.matches) play(); });

        if (mode === 'zeus') {
          // 하늘이 어두워지고 → 번개 두 번 → 카드 둘레에 전기가 튄다
          dark = T < 0 ? 0 : T < 0.15 ? step(T / 0.15, 3) * 0.55 : Math.max(0, 0.55 - step((T - 0.15) / 0.5, 5) * 0.55);
          const strike = (key: string, power: number) => once(key, () => {
            fx!.bolt = makeBolt(wx + (Math.random() - 0.5) * 6, -4, wx, W.y + 6, power);
            if (!reduce.matches) flashRef.current?.animate([{ opacity: 0 }, { opacity: 0.9 * power }, { opacity: 0 }], { duration: 260, easing: 'steps(3)' });
            burst(wx, W.y + 8, ['#FFE76A', '#FFFFFF', '#8FD8FF'], Math.round(26 * power));
            fx!.rings.push({ x: wx, y: wy, t: T, r: 34 * power, col: '#FFE76A' });
            if (!reduce.matches) sfx.thunder(power);
          });
          if (T > 0.15) strike('s1', 1);
          if (T > 0.42) strike('s2', 0.65);
          if ((T > 0.3 && T < 0.42) || T > 0.6) fx.bolt = [];
          if (T > 0.15 && T < 0.55) shake(5);
          W.flash = T > 0.15 && T < 0.3 ? 1 : T > 0.42 && T < 0.5 ? 0.7 : 0;
          if (T > 0.5 && T < 1.6 && Math.random() < 0.7) arcs.push(...crackle(W.x, W.y, 2));
          W.lift = step((T - 0.15) / 0.3, 4) * 10;
          // 아버지의 심판: 헤라클레스가 제우스에게 끌려가며 사라진다
          cards.forEach((c, i) => {
            if (kinds[i] !== 'heracles') return;
            if (T > 0.6 && T < 0.9) { const [cx2, cy2] = center(c); fx!.bolt!.push([[cx2, cy2], [wx, wy]]); sound('zap', sfx.zap); }
            const k = step((T - 0.75) / 0.6, 6);
            c.x += (W.x - c.x) * k * 0.8; c.y += (W.y - c.y) * k * 0.8; c.alpha = 1 - k;
            if (T > 0.6 && T < 0.75) c.flash = 0.8;
          });
        } else if (mode === 'heracles') {
          // 들어 올렸다가 내리찍기 → 잠깐 멈춤 → 충격파 · 바닥 균열 · 주변 카드 밀림
          const HIT = 0.36;
          W.lift = T < 0 ? 0 : T < 0.3 ? step(T / 0.3, 4) * 18 : T < HIT ? 18 - step((T - 0.3) / (HIT - 0.3), 2) * 18 : 0;
          if (T > 0) sound('windup', sfx.windup);
          if (T > HIT) sound('smash', sfx.smash);
          if (T > HIT) once('hit', () => {
            fx!.rings.push({ x: wx, y: wy + 10, t: T + 0.08, r: 70, col: '#FFD447' }, { x: wx, y: wy + 10, t: T + 0.2, r: 46, col: '#FFA05A' });
            fx!.cracks = floorCracks(wx, W.y + CARD_H - 2);
            burst(wx, wy + 18, ['#FFA05A', '#FFD447', '#77738F', '#5E5A78'], 34);
            if (!reduce.matches) flashRef.current?.animate([{ opacity: 0 }, { opacity: 0.35 }, { opacity: 0 }], { duration: 180, easing: 'steps(2)' });
          });
          W.flash = T > HIT && T < HIT + 0.1 ? 1 : 0;
          if (T > HIT + 0.08 && T < HIT + 0.45) shake(7 * (1 - (T - HIT - 0.08) / 0.37));
          cards.forEach((c, i) => {
            if (i === judgement.winnerIndex) return;
            if (kinds[i] === 'heracles') {
              // 영웅의 결투: 진 헤라클레스는 날아가며 구른다
              const k = step((T - HIT - 0.08) / 0.8, 8);
              c.x -= k * 90 * (c.x < W.x ? 1 : -1); c.y += -Math.sin(k * Math.PI) * 40 + k * 30; c.q = Math.floor(k * 6) % 4;
              return;
            }
            const [cx2, cy2] = center(c), dx = cx2 - wx, dy = cy2 - wy, l = Math.hypot(dx, dy) || 1;
            const k = (T - HIT - 0.08) / 0.5;
            const f = k <= 0 || k >= 1 ? 0 : k < 0.25 ? step(k / 0.25, 2) : 1 - step((k - 0.25) / 0.75, 5);
            c.x += (dx / l) * 9 * f; c.y += (dy / l) * 7 * f;
          });
        } else if (mode === 'medusa') {
          // 초록 빛 → 메두사의 눈 → 시선이 닿은 카드부터 차례로 돌이 된다
          tint = T > 0 && T < 1.9;
          const src = kinds.lastIndexOf('medusa');
          // 헤르메스는 시선을 피해 달아나므로 돌이 되지 않는다.
          // 거울의 저주: 다른 메두사는 마지막 메두사의 거울 같은 시선에 비친 자기 눈을 보고 먼저 돌이 된다.
          const rank = (k: string) => (k === 'medusa' ? 0 : k === 'zeus' || k === 'heracles' ? 1 : 2);
          const targets = cards.map((_, i) => i).filter((i) => i !== judgement.winnerIndex && i !== src && kinds[i] !== 'hermes')
            .sort((a, b) => rank(kinds[a]) - rank(kinds[b]) || a - b);
          const mirror = targets.some((i) => kinds[i] === 'medusa');
          const [mx, my] = src >= 0 ? center(cards[src]) : [BW / 2, 10];
          if (mirror && src >= 0) {
            cards[src].glint = T > 0.4 && T < 0.85 ? (T - 0.4) / 0.45 : 0;
            if (T > 0.4) sound('mirror', sfx.mirror);
            if (T > 0.4) once('mirror', () => fx!.rings.push({ x: mx, y: my, t: T, r: 40, col: '#E8F4FF' }, { x: mx, y: my, t: T + 0.15, r: 28, col: '#8CF0A8' }));
          }
          targets.forEach((i, n) => {
            const c = cards[i], start = 0.75 + n * 0.18, [cx2, cy2] = center(c);
            if (T > start - 0.25 && T < start + 0.2 && Math.floor(T * 20) % 2 === 0) beams.push([mx, my - 6, cx2, cy2, kinds[i] === 'medusa' ? 1 : 0]);
            c.stone = step((T - start) / 0.45, 9);
            if (c.stone >= 1) sound(`stone${i}`, sfx.petrify);
            if (c.stone >= 1) once(`s${i}`, () => {
              burst(cx2, c.y + CARD_H, ['#9A9A9A', '#CFCFCF', '#6E6E6E'], 12);
              fx!.stoneCracks.set(i, stoneCracks());
            });
            if (c.stone > 0 && c.stone < 1) { c.x += Math.random() < 0.5 ? -1 : 1; }
            const big = kinds[i] === 'zeus' || kinds[i] === 'heracles';
            if (big && T > start + 0.45 && T < start + 0.6) shake(4);
          });
          if (src >= 0 && !mirror) cards[src].flash = T > 0.55 && T < 0.75 && Math.floor(T * 16) % 2 === 0 ? 0.6 : 0;
          W.lift = step((T - 1.9) / 0.3, 3) * 8;
        } else if (mode === 'hermes') {
          // 모두 헤르메스: 다들 바람처럼 달아나고, 먼저 낸 헤르메스만 날개가 꺾여 떨어진다
          cards.forEach((c, i) => { if (i !== judgement.winnerIndex) flee(c, T - 0.15, i); });
          const k = step((T - 0.15) / 0.2, 2);
          W.x += k * 6 * (W.x < BW / 2 ? -1 : 1);
          if (T > 0.15) sound('flee', sfx.whoosh);
          if (T > 0.4) sound('fall', sfx.fall);
          if (T > 0.4) once('break', () => burst(wx, W.y + 4, ['#FFFFFF', '#BFE6FF'], 22));
          W.y += step((T - 0.4) / 0.6, 6) * 30; W.q = T > 0.6 ? 1 : 0;
          if (T > 0.4 && T < 0.55) shake(3);
        } else {
          // 특수 카드 없이 이긴 1등 카드: 떠오르며 빛난다
          W.lift = step(T / 0.3, 3) * 8;
          if (T > 0.25) glow = { x: wx, y: wy, T: T - 0.25 };
          if (T > 0.3) sound('shine', sfx.shine);
          if (T > 0.3) once('shine', () => burst(wx, W.y - 4, ['#FFF6DA', '#FFD447'], 16));
          cards.forEach((c, i) => { if (i !== judgement.winnerIndex) c.dim = step((T - 0.25) / 0.3, 3) * 0.45; });
        }
        const winT = { zeus: 0.45, heracles: 0.45, medusa: 1.9, hermes: 0.3, normal: 0.3 }[mode];
        W.halo = T > winT && mode !== 'hermes';
        // 다른 판에서 진 헤르메스는 바람처럼 도망친다 (메두사 판에서는 시선을 피해 먼저 달아난다)
        const fleeAt = mode === 'medusa' ? 0.35 : winT + 0.3;
        if (mode !== 'hermes') cards.forEach((c, i) => { if (kinds[i] === 'hermes' && i !== judgement.winnerIndex) flee(c, T - fleeAt, i); });
        if (mode !== 'hermes' && kinds.includes('hermes') && T > fleeAt + 0.12) sound('flee', sfx.whoosh);
        if (mode === 'medusa' && T > 0.1) sound('hiss', sfx.hiss);
        if (fx.winds.length === 0 && kinds.includes('hermes')) fx.winds = Array.from({ length: 9 }, () => ({ y: 8 + Math.random() * (BH - 16), len: 10 + Math.random() * 26, speed: 160 + Math.random() * 160, phase: Math.random() * BW }));
        fx.windT = mode === 'hermes' ? T - 0.1 : T - fleeAt + 0.05;
      }

      // 그리기: 배경과 연출은 2배로 키워서, 카드는 원래 해상도로
      const bgT = () => ctx.setTransform(2, 0, 0, 2, sx * 2, sy * 2);
      const cardT = () => ctx.setTransform(1, 0, 0, 1, sx * 2, sy * 2);
      bgT();
      drawRoom(tint);

      // 기준 무늬 장식: 비어 있다가 첫 카드가 나오면 무늬가 톡 채워진다
      const lead = leadSuit(shown);
      if (lead !== leadShown) {
        leadShown = lead; leadAt = t;
        if (lead && !reduce.matches) sfx.lead();
        if (lead && !reduce.matches) burst(BW / 2, 2 + (EMBLEM_SLOT.y + EMBLEM_SLOT.h / 2) * EMS / 2, ['#FFD447', '#FFF6DA'], 14);
      }
      {
        cardT();
        ctx.imageSmoothingEnabled = false;
        const ex = BW - Math.floor((EMBLEM_W * EMS) / 2), ey = 4;
        ctx.drawImage(emblemCanvas(!!lead), ex, ey, EMBLEM_W * EMS, EMBLEM_H * EMS);
        if (lead) {
          const age = reduce.matches ? 1 : t - leadAt;
          const k = age < 0.08 ? 0.5 : age < 0.16 ? 0.8 : 1;
          const sw = EMBLEM_SLOT.w * EMS, sh = EMBLEM_SLOT.h * EMS;
          const cx = ex + EMBLEM_SLOT.x * EMS + sw / 2, cy = ey + EMBLEM_SLOT.y * EMS + sh / 2;
          if (age < 0.12) { ctx.fillStyle = '#FFFFFF'; ctx.fillRect(cx - sw / 2, cy - sh / 2, sw, sh); }
          const dw = Math.round((sw * k) / EMS) * EMS, dh = Math.round((sh * k) / EMS) * EMS;
          ctx.drawImage(suitCanvas(lead), Math.round(cx - dw / 2), Math.round(cy - dh / 2), dw, dh);
        }
        bgT();
      }

      // 바닥 균열 (헤라클레스)
      if (fx) for (const crack of fx.cracks) for (let i = 1; i < crack.length; i++) {
        const [a, b] = crack[i - 1], [c, d] = crack[i];
        line(a, b + 1, c, d + 1, 2, '#8A86A6'); line(a, b, c, d, 2, '#14121E');
      }
      // 1등 카드 뒤의 빛줄기
      if (glow) {
        const rot = Math.floor(glow.T / 0.12) * (Math.PI / 16), len = 30 + step(Math.min(1, glow.T / 0.3), 3) * 20;
        for (let i = 0; i < 8; i++) {
          const a = rot + (i * Math.PI) / 4;
          ctx.globalAlpha = 0.22;
          line(glow.x, glow.y, glow.x + Math.cos(a) * len, glow.y + Math.sin(a) * len * 0.85, 6, '#FFE9A0');
          ctx.globalAlpha = 0.4;
          line(glow.x, glow.y, glow.x + Math.cos(a) * len * 0.8, glow.y + Math.sin(a) * len * 0.68, 2, '#FFF6DA');
        }
        ctx.globalAlpha = 1;
      }

      const meSeat = ss.find((s) => s.isMe);
      const myCardOnTable = shown.some((p) => meSeat && p.player === meSeat.id);
      if (mine && !myCardOnTable && !res) {
        const [x, y] = slots[4];
        for (let i = 0; i < CARD_W; i += 4) { rect(x + i, y, 2, 1, '#FFD447'); rect(x + i, y + CARD_H - 1, 2, 1, '#FFD447'); }
        for (let i = 0; i < CARD_H; i += 4) { rect(x, y + i, 1, 2, '#FFD447'); rect(x + CARD_W - 1, y + i, 1, 2, '#FFD447'); }
      }
      liftTop.clear();
      cards.forEach((d) => liftTop.set(d.id, Math.round(d.y - d.lift)));
      [...cards].sort((a, b) => a.y - b.y).forEach((d) => {
        const img = d.q ? rotated(d.c, d.q) : d.c, x = Math.round(d.x), y = Math.round(d.y), lift = Math.round(d.lift);
        // 잔상 (도망치는 헤르메스)
        d.ghosts.forEach((g) => { ctx.globalAlpha = g.a; cardT(); ctx.drawImage(img, Math.round(g.x) * 2, Math.round(g.y) * 2); bgT(); });
        ctx.globalAlpha = d.alpha;
        if (d.alpha <= 0) { ctx.globalAlpha = 1; return; }
        rect(x + 2, y + 3, img.width / 2, img.height / 2, 'rgba(0,0,0,0.35)');
        if (d.halo) {
          const pulse = Math.floor(t * 4) % 2;
          rect(x - 3 - pulse, y - lift - 3 - pulse, CARD_W + 6 + pulse * 2, CARD_H + 6 + pulse * 2, 'rgba(255,212,71,0.45)');
          rect(x - 2, y - lift - 2, CARD_W + 4, CARD_H + 4, '#FFD447');
        }
        cardT();
        ctx.drawImage(img, x * 2, (y - lift) * 2);
        if (d.stone > 0) {
          const card = shown[d.idx].card;
          const rows = Math.round(ART_H * Math.min(1, d.stone));
          ctx.drawImage(cardCanvas(card, true), 0, 0, ART_W, rows, x * 2, (y - lift) * 2, ART_W, rows);
          if (rows < ART_H) { ctx.fillStyle = '#E8E8E8'; ctx.fillRect(x * 2, (y - lift) * 2 + rows - 1, ART_W, 2); }
          const sc = fx?.stoneCracks.get(d.idx);
          if (sc) for (const crack of sc) for (let i = 1; i < crack.length; i++) {
            const [a, b] = crack[i - 1], [c, e] = crack[i];
            line(x * 2 + a, (y - lift) * 2 + b, x * 2 + c, (y - lift) * 2 + e, 1, '#3A3A3A');
          }
        }
        if (d.glint > 0) {
          // 카드 위를 비스듬히 훑고 지나가는 거울 빛
          ctx.save();
          ctx.beginPath(); ctx.rect(x * 2, (y - lift) * 2, img.width, img.height); ctx.clip();
          const band = Math.round(step(d.glint, 8) * (img.width + img.height)) - img.height;
          for (let r = 0; r < img.height; r += 2) {
            ctx.globalAlpha = 0.75; ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x * 2 + band + r * 0.6, (y - lift) * 2 + r, 10, 2);
            ctx.globalAlpha = 0.4; ctx.fillStyle = '#BFE6FF'; ctx.fillRect(x * 2 + band + r * 0.6 + 12, (y - lift) * 2 + r, 4, 2);
          }
          ctx.restore();
          ctx.globalAlpha = 1;
        }
        if (d.flash > 0) { ctx.globalAlpha = d.flash; ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x * 2, (y - lift) * 2, img.width, img.height); }
        if (d.dim > 0) { ctx.globalAlpha = d.dim; ctx.fillStyle = '#0F1030'; ctx.fillRect(x * 2, (y - lift) * 2, img.width, img.height); }
        bgT();
        ctx.globalAlpha = 1;
      });

      if (dark > 0) { ctx.globalAlpha = dark; rect(0, 0, BW, BH, '#05061A'); ctx.globalAlpha = 1; }
      if (fx && fx.result.judgement.mode === 'medusa') {
        const T = t - fx.t0 - 0.2;
        if (T > 0.1 && T < 1.4) {
          const s = T < 0.3 ? 2 : 4, blink = T > 0.8 && T < 1.0;
          grid(ctx, EYE, Math.floor(BW / 2) - 6 * s, 10, s, { a: '#8CF0A8', w: blink ? '#FF4D3D' : '#FFF6DA', d: '#FF4D3D' });
        }
      }
      beams.forEach(([a, b, c, d, m]) => {
        if (m) { line(a, b, c, d, 3, 'rgba(232,244,255,0.6)'); line(a, b, c, d, 1, '#FFFFFF'); } // 거울 시선 (은빛)
        else { line(a, b, c, d, 3, 'rgba(140,240,168,0.55)'); line(a, b, c, d, 1, '#DFFFE6'); }
      });
      if (fx?.bolt) for (const pts of fx.bolt) for (let i = 1; i < pts.length; i++) {
        const [a, b] = pts[i - 1], [c, d] = pts[i], main = pts.length > 3;
        line(a, b, c, d, main ? 3 : 1, '#FFE76A'); if (main) line(a, b, c, d, 1, '#FFFFFF');
      }
      arcs.forEach((pts) => { for (let i = 1; i < pts.length; i++) line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], 1, Math.random() < 0.5 ? '#FFFFFF' : '#8FD8FF'); });
      if (fx) {
        const T = t - fx.t0 - 0.2;
        fx.rings.forEach((r) => {
          const k = (T - r.t) / 0.45;
          if (k <= 0 || k >= 1) return;
          const rad = step(k, 6) * r.r, n = Math.max(12, Math.round(rad * 1.6));
          ctx.globalAlpha = 1 - step(k, 4) * 0.8;
          for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; rect(r.x + Math.cos(a) * rad - 1, r.y + Math.sin(a) * rad * 0.55 - 1, 3, 3, r.col); }
          ctx.globalAlpha = 1;
        });
        // 바람 줄기 (헤르메스)
        const wt = fx.windT;
        if (wt > 0 && wt < 1.1) {
          ctx.globalAlpha = wt < 0.8 ? 0.55 : 0.55 * (1 - (wt - 0.8) / 0.3);
          fx.winds.forEach((w) => { const x = ((w.phase + wt * w.speed) % (BW + w.len)) - w.len; rect(x, w.y, w.len, 1, '#E8F6FF'); rect(x + w.len * 0.3, w.y + 1, w.len * 0.5, 1, '#9FD4FF'); });
          ctx.globalAlpha = 1;
        }
      }
      if (glow) {
        // 반짝이는 별 4개가 카드 둘레를 돈다
        for (let i = 0; i < 4; i++) {
          const a = Math.floor(glow.T / 0.1) * 0.35 + (i * Math.PI) / 2, px = Math.round(glow.x + Math.cos(a) * 26), py = Math.round(glow.y - 6 + Math.sin(a) * 32);
          const big = (Math.floor(glow.T * 8) + i) % 3 === 0;
          rect(px - 1, py - 1, 2, 2, '#FFFFFF');
          if (big) { rect(px - 4, py - 1, 3, 2, '#FFE76A'); rect(px + 1, py - 1, 3, 2, '#FFE76A'); rect(px - 1, py - 4, 2, 3, '#FFE76A'); rect(px - 1, py + 1, 2, 3, '#FFE76A'); }
        }
      }
      parts.forEach((p) => { p.vy += 160 / 60; p.x += p.vx / 60; p.y += p.vy / 60; p.life -= 1 / 60; rect(p.x, p.y, 2, 2, p.c); });
      parts = parts.filter((p) => p.life > 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      // 이름표와 타이머 (DOM이라 글자가 선명하다)
      const labels = labelsRef.current;
      if (labels) {
        labels.textContent = '';
        ss.forEach((seat) => {
          const slot = slotOf(seat.id), [x, y] = slots[slot];
          const lab = document.createElement('div');
          lab.className = `gt-label${seat.isMe ? ' me' : ''}`;
          lab.textContent = seat.name;
          lab.style.left = `${OX + (x + CARD_W / 2) * SC}px`;
          const top = Math.min(y, liftTop.get(seat.id) ?? y);
          lab.style.top = `${(slot < 3 ? top - 9 : y + CARD_H + 1) * SC}px`;
          labels.append(lab);
        });
      }
      const tm = timerRef.current;
      if (tm) {
        const [x, y] = slots[4];
        tm.textContent = mine && !myCardOnTable && !res && tl !== null ? `${tl}초\n${props.current.hurry ? '빨리!' : '내 차례'}` : '';
        tm.style.left = `${OX + (x + CARD_W / 2) * SC}px`;
        tm.style.top = `${(y + CARD_H / 2) * SC}px`;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);

  const lead = leadSuit(result ? result.plays : plays);
  return (
    <div ref={wrap} className="gt-wrap px">
      <canvas ref={canvasRef} className="gt-canvas" aria-label="게임 테이블" />
      <div className="sr-only" aria-live="polite">{lead ? `기준 무늬 ${suitLabel(lead)}` : ''}</div>
      <div ref={labelsRef} />
      <div ref={timerRef} className={`gt-timer mono${hurry ? ' hurry' : ''}`} />
      <div ref={flashRef} className="gt-flash" />
    </div>
  );
}
