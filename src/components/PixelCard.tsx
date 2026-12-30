'use client';

import { useEffect, useRef } from 'react';
import type { Card } from '@/game/types';
import { ART_H, ART_W, CARD_H, CARD_W, drawCard } from '@/pixel/draw';

interface Props {
  card: Card;
  /** 배경 도트 기준 배율. 2면 64×88px */
  scale?: number;
  className?: string;
}

/** 카드를 보여 준다. scale=2면 64×88px로, 카드 그림 도트 1개가 화면 1px이 된다. */
export function PixelCard({ card, scale = 2, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const x = cv.getContext('2d')!;
    x.clearRect(0, 0, ART_W, ART_H);
    drawCard(x, card);
  }, [card]);
  return (
    <canvas
      ref={ref}
      width={ART_W}
      height={ART_H}
      className={className}
      style={{ width: CARD_W * scale, height: CARD_H * scale, imageRendering: 'pixelated', display: 'block' }}
      aria-hidden="true"
    />
  );
}
