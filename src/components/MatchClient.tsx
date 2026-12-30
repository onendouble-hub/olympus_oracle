'use client';

import { useCallback, useEffect, useState } from 'react';
import { currentPlayer } from '@/game';
import type { MatchView } from '@/game/match';
import type { NoId } from '@/net/client';
import type { RoomRequest } from '@/net/protocol';
import { GameScreen, TURN_SECONDS } from './GameScreen';

const COLORS = ['#3479B4', '#A0692F', '#2F8A59', '#6A44A3', '#8E4A24', '#A63A5C'];

interface Props {
  view: MatchView;
  send: (req: NoId<RoomRequest>) => Promise<{ ok: boolean; error?: string }>;
  onDismiss: () => void;
  /** 게임 중 나가기 (내 자리는 AI 가 이어받는다) */
  onExit: () => void;
}

/** 멀티플레이 게임 화면: 서버가 보낸 상태를 그리고, 선언 · 카드만 서버로 보낸다. 시간은 서버 시계 기준. */
export function MatchClient({ view, send, onDismiss, onExit }: Props) {
  const [offset, setOffset] = useState(0);
  const [, setTick] = useState(0);
  const [sent, setSent] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { setOffset(view.serverNow - Date.now()); }, [view]);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, []);

  const g = view.game;
  const me = view.me ?? '';
  const stepKey = `${g.round}-${g.turn}-${g.phase}-${g.currentPlays.length}`;
  const serverNow = Date.now() + offset;
  const secs = (t: number | null) => (t === null ? null : Math.max(0, Math.ceil((t - serverNow) / 1000)));

  const bidDone = sent === stepKey && g.phase === 'bidding' ? [...view.bidDone, me] : view.bidDone;
  const myTurn = g.phase === 'playing' && currentPlayer(g)?.id === me && sent !== stepKey;
  const myBidPending = g.phase === 'bidding' && !bidDone.includes(me);
  const left = myTurn || myBidPending ? Math.min(TURN_SECONDS, secs(view.deadline) ?? 0) : null;
  const turnLeft = g.phase === 'turnEnd' ? secs(view.stepAt) : null;
  const roundLeft = g.phase === 'roundEnd' ? secs(view.stepAt) : null;

  const submit = useCallback(async (req: NoId<RoomRequest>) => {
    setSent(stepKey);
    setError('');
    const r = await send(req);
    if (!r.ok) { setSent(''); setError(r.error ?? '보내지 못했어요.'); }
  }, [send, stepKey]);

  const onBid = useCallback((value: number) => void submit({ type: 'bid', value }), [submit]);
  const onPlay = useCallback((cardId: string) => void submit({ type: 'play', cardId }), [submit]);
  // 시간이 다 됐을 때 고른 것이 있으면 보낸다. 없으면 서버가 대신 낸다.
  const onExpire = useCallback(({ bid, pick }: { bid: number | null; pick: string | null }) => {
    if (g.phase === 'bidding' && bid !== null) onBid(bid);
    else if (g.phase === 'playing' && pick) onPlay(pick);
  }, [g.phase, onBid, onPlay]);

  const index = new Map(g.players.map((p, i) => [p.id, i]));
  const colorOf = (id: string) => (id === me ? '#FFD447' : g.anonymous && g.phase !== 'gameOver' ? '#4D52A8' : COLORS[(index.get(id) ?? 0) % COLORS.length]);

  return (
    <GameScreen
      game={g} me={me} left={left} turnLeft={turnLeft} roundLeft={roundLeft}
      onBid={onBid} onPlay={onPlay} onExpire={onExpire} colorOf={colorOf}
      bidDone={bidDone} standIn={view.standIn}
      endActions={<button type="button" className="btn px" onClick={onDismiss}>대기실로</button>}
      onExit={onExit}
      exitNote={g.players.filter((p) => !p.isAI && p.id !== me).length > 0 || view.standIn.length > 0
        ? '내 자리는 AI가 이어서 끝까지 진행해요. 이 게임에는 다시 들어올 수 없어요.'
        : '남은 사람이 없어서 나가면 방이 닫혀요.'}
      footer={error ? <p className="err" role="alert">{error}</p> : null}
    />
  );
}
