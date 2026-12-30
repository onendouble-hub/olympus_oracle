'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { advance, aiBid, aiPlay, createGame, currentPlayer, effectMs, legalCards, playCard, strength, submitBid } from '@/game';
import type { GameState, Persona, Player } from '@/game';
import { GameScreen, ROUND_RESULT_SECONDS, TURN_RESULT_SECONDS, TURN_SECONDS } from './GameScreen';

const ME = 'me';
const BOT_POOL: { name: string; persona: Persona; color: string }[] = [
  { name: '아테나', persona: 'athena', color: '#6A44A3' },
  { name: '아레스', persona: 'ares', color: '#8E4A24' },
  { name: '디오니소스', persona: 'dionysus', color: '#2F8A59' },
  { name: '아폴론', persona: 'apollo', color: '#3479B4' },
  { name: '아르테미스', persona: 'athena', color: '#A0692F' },
];

/**
 * seconds부터 1초씩 센다. key가 바뀌면 처음부터 다시 세고, 0이 되면 onDone을 한 번 부른다.
 * 활성 상태가 아니면 null을 돌려준다.
 */
function useCountdown(active: boolean, key: string, seconds: number, onDone?: () => void): number | null {
  const [left, setLeft] = useState(seconds);
  const cb = useRef(onDone);
  cb.current = onDone;
  useEffect(() => { setLeft(seconds); }, [key, seconds]);
  useEffect(() => {
    if (!active) return;
    if (left <= 0) { cb.current?.(); return; }
    const id = setTimeout(() => setLeft((v) => v - 1), 1000);
    return () => clearTimeout(id);
  }, [active, left]);
  return active ? Math.max(0, left) : null;
}

/** 혼자 연습: 브라우저 안에서 AI 와 게임을 진행한다. */
export function PlayClient() {
  const params = useSearchParams();
  const router = useRouter();
  const [game, setGame] = useState<GameState | null>(null);

  // 게임 만들기 (브라우저에서만: 셔플 시드가 매번 달라야 해서)
  useEffect(() => {
    const bots = Math.max(1, Math.min(5, Number(params.get('bots') ?? 3)));
    const players: Player[] = [
      { id: ME, name: params.get('name') || '나', isAI: false },
      ...BOT_POOL.slice(0, bots).map((b, i) => ({ id: `bot${i}`, name: b.name, isAI: true, persona: b.persona })),
    ];
    setGame(createGame({ players, anonymous: params.get('anon') === '1' }));
  }, [params]);

  const now = game ? currentPlayer(game) : null;
  const myTurn = !!game && game.phase === 'playing' && now?.id === ME;
  const myBidPending = !!game && game.phase === 'bidding' && game.bids[ME] === null;
  const stepKey = game ? `${game.round}-${game.turn}-${game.phase}-${game.currentPlays.length}` : '';

  // AI 승리 선언
  useEffect(() => {
    if (!game || game.phase !== 'bidding') return;
    const pending = game.players.filter((p) => p.isAI && game.bids[p.id] === null);
    if (!pending.length) return;
    const id = setTimeout(() => setGame((g) => (g ? pending.reduce((s, p) => submitBid(s, p.id, aiBid(s, p.id)), g) : g)), 400);
    return () => clearTimeout(id);
  }, [game]);

  // AI 카드 내기
  useEffect(() => {
    if (!game || game.phase !== 'playing' || !now?.isAI) return;
    const id = setTimeout(() => setGame((g) => (g ? playCard(g, now.id, aiPlay(g, now.id)) : g)), 650);
    return () => clearTimeout(id);
  }, [game, now]);

  const next = () => setGame((g) => (g ? advance(g) : g));
  const onBid = useCallback((value: number) => setGame((g) => (g && g.bids[ME] === null ? submitBid(g, ME, value) : g)), []);
  const onPlay = useCallback((cardId: string) => setGame((g) => (g && currentPlayer(g)?.id === ME ? playCard(g, ME, cardId) : g)), []);
  const onExpire = useCallback(({ bid, pick }: { bid: number | null; pick: string | null }) => {
    setGame((g) => {
      if (!g) return g;
      if (g.phase === 'bidding' && g.bids[ME] === null) return submitBid(g, ME, bid ?? 0);
      if (g.phase === 'playing' && currentPlayer(g)?.id === ME) {
        const weakest = [...legalCards(g.hands[ME], g.currentPlays)].sort((a, b) => strength(a) - strength(b))[0];
        return playCard(g, ME, pick ?? weakest.id);
      }
      return g;
    });
  }, []);

  const left = useCountdown(myBidPending || myTurn, stepKey, TURN_SECONDS);
  // 턴 결과: 판정 연출이 끝난 뒤 결과 판을 3초 보여 주고 넘어간다
  const turnSeconds = TURN_RESULT_SECONDS + Math.ceil(effectMs(game?.phase === 'turnEnd' ? game.lastTurn : null) / 1000);
  const turnLeft = useCountdown(game?.phase === 'turnEnd', stepKey, turnSeconds, next);
  const roundLeft = useCountdown(game?.phase === 'roundEnd', stepKey, ROUND_RESULT_SECONDS, next);

  if (!game) return <main className="app"><p className="note">게임을 준비하고 있어요…</p></main>;

  const colorOf = (id: string) => (id === ME ? '#FFD447' : game.anonymous ? '#4D52A8' : BOT_POOL[Number(id.replace('bot', ''))]?.color ?? '#3B3F86');

  return (
    <GameScreen
      game={game} me={ME} left={left} turnLeft={turnLeft} roundLeft={roundLeft}
      onBid={onBid} onPlay={onPlay} onExpire={onExpire} colorOf={colorOf}
      endActions={<Link href="/lobby" className="btn px link-btn">로비로</Link>}
      onExit={() => router.push('/lobby')}
      exitNote="진행 중인 연습 게임은 저장되지 않고 사라져요."
      footer={<p className="note">혼자 연습 · AI와 대전</p>}
    />
  );
}
