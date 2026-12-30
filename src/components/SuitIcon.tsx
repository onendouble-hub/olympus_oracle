'use client';

import { useEffect, useRef } from 'react';
import type { Suit } from '@/game/types';
import { grid } from '@/pixel/draw';
import { SUIT_BIG } from '@/pixel/sprites';

const INK: Record<Suit, string> = { heart: '#D63A2F', diamond: '#D63A2F', spade: '#1B1C3A', club: '#1B1C3A' };

/** 카드와 같은 도트 무늬 아이콘. scale 은 도트 한 칸의 크기(px). */
export function SuitIcon({ suit, scale = 3 }: { suit: Suit; scale?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const x = cv.getContext('2d');
    if (!x) return;
    x.clearRect(0, 0, 13, 13);
    const m = SUIT_BIG[suit];
    grid(x, m, 0, Math.floor((13 - m.length) / 2), 1, { a: INK[suit] });
  }, [suit]);
  return (
    <canvas ref={ref} width={13} height={13} aria-hidden="true"
      style={{ width: 13 * scale, height: 13 * scale, imageRendering: 'pixelated', display: 'block' }} />
  );
}
