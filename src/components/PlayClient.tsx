'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  advance, aiBid, aiPlay, createGame, currentPlayer, displayName, legalCards, playCard, ranking, strength, submitBid,
} from '@/game';
import type { Card, GameState, Persona, Player } from '@/game';
import { cardName } from './cardName';
import { GameTable, type Seat } from './GameTable';
import { PixelCard } from './PixelCard';

const ME = 'me';
const TURN_SECONDS = 10; // 승리 선언 · 카드 내기 제한 시간
const HURRY_SECONDS = 5; // 이 시간 아래로 남았는데 아직 안 골랐으면 재촉한다
const TURN_RESULT_SECONDS = 3; // 턴 결과를 보여 주는 시간
const ROUND_RESULT_SECONDS = 3; // 라운드 점수표를 보여 주는 시간
const BOT_POOL: { name: string; persona: Persona; color: string }[] = [
  { name: '아테나', persona: 'athena', color: '#6A44A3' },
  { name: '아레스', persona: 'ares', color: '#8E4A24' },
  { name: '디오니소스', persona: 'dionysus', color: '#2F8A59' },
  { name: '아폴론', persona: 'apollo', color: '#3479B4' },
  { name: '아르테미스', persona: 'athena', color: '#A0692F' },
];
const BONUS_COLOR = (p: number) => (p > 0 ? 'var(--gold)' : 'var(--red)');
const MODE_TITLE = { zeus: 'ZEUS STRIKE!', heracles: 'HERO SMASH!', medusa: 'MEDUSA!', hermes: 'FALL!', normal: 'WIN!' } as const;
const MODE_COLOR = { zeus: '#FFD447', heracles: '#FFA05A', medusa: '#8CF0A8', hermes: '#FF4D3D', normal: '#FFF6DA' } as const;

/**
 * seconds부터 1초씩 센다. key가 바뀌면 처음부터 다시 세고, 0이 되면 onDone을 한 번 부른다.
 * 활성 상태가 아니면 null을 돌려준다.
 */
function useCountdown(active: boolean, key: string, seconds: number, onDone: () => void): number | null {
  const [left, setLeft] = useState(seconds);
  const cb = useRef(onDone);
  cb.current = onDone;
  useEffect(() => { setLeft(seconds); }, [key, seconds]);
  useEffect(() => {
    if (!active) return;
    if (left <= 0) { cb.current(); return; }
    const id = setTimeout(() => setLeft((v) => v - 1), 1000);
    return () => clearTimeout(id);
  }, [active, left]);
  return active ? Math.max(0, left) : null;
}

function TimeBar({ left, total, hurry, label }: { left: number; total: number; hurry: boolean; label: string }) {
  return (
    <div className={`timebar-row${hurry ? ' hurry' : ''}`}>
      <div className="timebar" role="img" aria-label={`${label} 남은 시간 ${left}초`}>
        {Array.from({ length: total }, (_, i) => <span key={i} className={i < left ? 'on' : ''} />)}
      </div>
      <span className="mono timebar-num">{left}</span>
    </div>
  );
}

/** 멀티플레이에서는 누구도 진행을 멈출 수 없으므로, 버튼 없이 남은 시간만 보여 준다. */
function AutoNext({ left, total, label }: { left: number; total: number; label: string }) {
  return (
    <div className="auto-next" role="timer" aria-live="off">
      <span>{label} <b className="mono">{left}</b>초</span>
      <div className="timebar" style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }} aria-hidden="true">
        {Array.from({ length: total }, (_, i) => <span key={i} className={i < left ? 'on' : ''} />)}
      </div>
    </div>
  );
}

export function PlayClient() {
  const params = useSearchParams();
  const [game, setGame] = useState<GameState | null>(null);
  const [bid, setBid] = useState<number | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [introRound, setIntroRound] = useState<number | null>(null);

  // 게임 만들기 (브라우저에서만: 셔플 시드가 매번 달라야 해서)
  useEffect(() => {
    const bots = Math.max(1, Math.min(5, Number(params.get('bots') ?? 3)));
    const players: Player[] = [
      { id: ME, name: params.get('name') || '나', isAI: false },
      ...BOT_POOL.slice(0, bots).map((b, i) => ({ id: `bot${i}`, name: b.name, isAI: true, persona: b.persona })),
    ];
    setGame(createGame({ players, anonymous: params.get('anon') === '1' }));
  }, [params]);

  // 새 라운드가 시작되면 라운드 안내를 잠깐 띄운다
  const round = game?.round ?? 0;
  useEffect(() => {
    if (!round) return;
    setIntroRound(round);
    const id = setTimeout(() => setIntroRound(null), 1800);
    return () => clearTimeout(id);
  }, [round]);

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
  const submitMyBid = (value: number) => { setGame((g) => (g ? submitBid(g, ME, value) : g)); setBid(null); };
  const playMine = (cardId: string) => { setGame((g) => (g ? playCard(g, ME, cardId) : g)); setPick(null); };

  const hand = game?.hands[ME] ?? [];
  const legal = useMemo(() => (game && myTurn ? legalCards(hand, game.currentPlays) : []), [game, myTurn, hand]);
  const isLegal = (c: Card) => legal.some((x) => x.id === c.id);

  // 내 차례 제한 시간 (승리 선언 · 카드 내기)
  const left = useCountdown(myBidPending || myTurn, stepKey, TURN_SECONDS, () => {
    if (myBidPending) submitMyBid(bid ?? 0);
    else if (myTurn) playMine(pick ?? [...legal].sort((a, b) => strength(a) - strength(b))[0].id);
  });
  // 자동으로 넘어가는 화면의 남은 시간 (멀티플레이 기준: 버튼 없이 시간으로만 진행)
  const turnLeft = useCountdown(game?.phase === 'turnEnd', stepKey, TURN_RESULT_SECONDS, next);
  const roundLeft = useCountdown(game?.phase === 'roundEnd', stepKey, ROUND_RESULT_SECONDS, next);

  const hurry = left !== null && left < HURRY_SECONDS && ((myBidPending && bid === null) || (myTurn && !pick));

  if (!game) return <main className="app"><p className="note">게임을 준비하고 있어요…</p></main>;

  const name = (id: string) => (id === ME ? '나' : displayName(game, id, ME));
  const seats: Seat[] = game.players.map((p) => ({ id: p.id, name: name(p.id), isMe: p.id === ME }));
  const res = game.phase === 'turnEnd' ? game.lastTurn : null;
  const colorOf = (id: string) => (id === ME ? '#FFD447' : game.anonymous ? '#4D52A8' : BOT_POOL[Number(id.replace('bot', ''))]?.color ?? '#3B3F86');
  const showAI = !game.anonymous || game.phase === 'gameOver';
  const inTurns = game.phase === 'playing' || game.phase === 'turnEnd';

  return (
    <main className="app">
      <header className="hud px">
        <div className="hud-round">
          <span className="hud-label">라운드</span>
          <b className="mono">{game.round}<small>/{game.maxRounds}</small></b>
          <div className="round-dots" aria-hidden="true">
            {Array.from({ length: game.maxRounds }, (_, i) => <span key={i} className={i < game.round - 1 ? 'done' : i === game.round - 1 ? 'now' : ''} />)}
          </div>
        </div>
        <div className="hud-turn">
          <span className="hud-label">{game.phase === 'bidding' ? '승리 선언' : game.phase === 'roundEnd' || game.phase === 'gameOver' ? '정산' : '턴'}</span>
          <b className="mono">{inTurns ? <>{game.turn}<small>/{game.round}</small></> : '–'}</b>
        </div>
        <div className="hud-score">
          <span className="hud-label">내 점수</span>
          <b className="mono">{game.scores[ME]}</b>
        </div>
      </header>

      <div className="players" style={{ ['--n' as string]: game.players.length }}>
        {game.players.map((p) => (
          <div key={p.id} className={`pl px${p.id === ME ? ' me' : ''}${now?.id === p.id ? ' turn' : ''}${res?.winner === p.id ? ' win' : ''}`}>
            <div className="av px" style={{ background: colorOf(p.id), color: p.id === ME ? '#1B1C3A' : undefined }}>{name(p.id)[0]}</div>
            <span className="n">{name(p.id)}</span>
            <span className="s mono">{game.won[p.id]}/{game.bids[p.id] ?? '?'}</span>
            {p.isAI && showAI && <span className="ai mono">AI</span>}
          </div>
        ))}
      </div>

      <div className="table-area">
        <GameTable seats={seats} plays={game.currentPlays} result={res} myTurn={myTurn} timeLeft={left} hurry={hurry} />
        {introRound !== null && game.phase === 'bidding' && (
          <div className="round-intro" role="status">
            <b className="mono">ROUND {introRound}</b>
            <span>{introRound}라운드 · 카드 {introRound}장 · 턴 {introRound}번</span>
          </div>
        )}
      </div>

      {game.phase === 'bidding' && (
        <section className={`lower${hurry ? ' hurry' : ''}`} aria-label="승리 선언">
          <div className="hint"><strong>{game.round}라운드에 몇 번 승리할까요?</strong>
            {hurry ? <span className="hurry-msg mono" role="alert">빨리 선언하세요!</span> : <span>손패 {hand.length}장 · 0~{game.round}</span>}
          </div>
          {myBidPending && left !== null && <TimeBar left={left} total={TURN_SECONDS} hurry={hurry} label="승리 선언" />}
          <div className="hand">{hand.map((c) => <PixelCard key={c.id} card={c} />)}</div>
          <div className="bids" role="radiogroup" aria-label="승리 선언 수">
            {Array.from({ length: game.round + 1 }, (_, n) => (
              <button key={n} type="button" role="radio" aria-checked={bid === n} className="chip px" disabled={!myBidPending} onClick={() => setBid(n)}>{n}</button>
            ))}
          </div>
          <button type="button" className="btn px" disabled={!myBidPending || bid === null} onClick={() => bid !== null && submitMyBid(bid)}>
            {myBidPending ? (bid === null ? '숫자를 고르세요' : `${bid}번 승리로 선언하기`) : '다른 플레이어를 기다리는 중'}
          </button>
        </section>
      )}

      {inTurns && (
        <section className={`lower${hurry ? ' hurry' : ''}`} aria-label="내 손패">
          {res && (
            <div className="panel over px" role="status">
              <b className="title mono" style={{ color: MODE_COLOR[res.judgement.mode] }}>{MODE_TITLE[res.judgement.mode]}</b>
              <div className="row"><span>승자 · {name(res.winner)} ({cardName(res.plays[res.judgement.winnerIndex].card)})</span><strong>+1승</strong></div>
              {res.bonuses.map((b, i) => (
                <div key={i} className="row"><span>{name(b.player)} · {b.name}</span><strong style={{ color: BONUS_COLOR(b.points) }}>{b.points > 0 ? '+' : ''}{b.points}</strong></div>
              ))}
              <AutoNext left={turnLeft ?? 0} total={TURN_RESULT_SECONDS} label={game.turn >= game.round ? '라운드 정산까지' : '다음 턴까지'} />
            </div>
          )}
          <div className="hint"><strong>내 손패 {hand.length}장</strong>
            {hurry ? <span className="hurry-msg mono" role="alert">빨리 내세요!</span> : <span>승리 {game.won[ME]} / 선언 {game.bids[ME]}{myTurn ? ' · 내 차례' : ''}</span>}
          </div>
          {myTurn && left !== null && <TimeBar left={left} total={TURN_SECONDS} hurry={hurry} label="카드 내기" />}
          <div className="hand">
            {hand.map((c) => {
              const ok = myTurn && isLegal(c);
              return (
                <button key={c.id} type="button" className="hand-card" aria-disabled={!ok} aria-pressed={pick === c.id}
                  aria-label={cardName(c) + (ok ? '' : ', 지금 낼 수 없음')}
                  onClick={() => ok && setPick(pick === c.id ? null : c.id)}>
                  <PixelCard card={c} />
                </button>
              );
            })}
          </div>
          <button type="button" className="btn px" disabled={!myTurn || !pick} onClick={() => pick && playMine(pick)}>
            {!myTurn ? `${now ? name(now.id) : ''} 차례` : pick ? `${cardName(hand.find((c) => c.id === pick)!)} 내기` : '낼 카드를 고르세요'}
          </button>
        </section>
      )}

      {(game.phase === 'roundEnd' || game.phase === 'gameOver') && (
        <section className="panel px" aria-label={game.phase === 'gameOver' ? '최종 결과' : `${game.round}라운드 결과`}>
          <b className="title mono" style={{ color: 'var(--gold)' }}>{game.phase === 'gameOver' ? 'GAME OVER' : `ROUND ${game.round} 결과`}</b>
          <p className="note" style={{ margin: 0 }}>{game.phase === 'gameOver' ? `${game.maxRounds}라운드가 모두 끝났어요` : `${game.round}라운드 끝 · 총 ${game.maxRounds}라운드 중 ${game.maxRounds - game.round}라운드 남음`}</p>
          <table className="score-table">
            <thead><tr><th scope="col">플레이어</th><th scope="col">선언/승리</th><th scope="col">기본</th><th scope="col">보너스</th><th scope="col">총점</th></tr></thead>
            <tbody>
              {(game.phase === 'gameOver' ? ranking(game).map((r) => r.player) : game.players).map((p) => {
                const r = game.history[game.history.length - 1].find((x) => x.player === p.id)!;
                const label = p.id === ME ? `${p.name} (나)` : game.phase === 'gameOver' && game.anonymous ? `${p.alias} = ${p.name}` : name(p.id);
                return (
                  <tr key={p.id} className={p.id === ME ? 'me' : ''}>
                    <th scope="row">{label}{p.isAI && showAI ? ' · AI' : ''}</th>
                    <td>{r.bid}/{r.won}</td>
                    <td style={{ color: r.base < 0 ? 'var(--red)' : undefined }}>{r.base}</td>
                    <td style={{ color: r.bonus < 0 ? 'var(--red)' : undefined }}>{r.bonus}</td>
                    <td><b>{game.scores[p.id]}</b></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {game.phase === 'gameOver' ? (
            <>
              <div className="row" style={{ fontSize: 16 }}><span>우승</span><strong style={{ color: 'var(--gold)' }}>{ranking(game).filter((r) => r.rank === 1).map((r) => r.player.name).join(', ')}</strong></div>
              <Link href="/lobby" className="btn px" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>로비로</Link>
            </>
          ) : (
            <AutoNext left={roundLeft ?? 0} total={ROUND_RESULT_SECONDS} label={`${game.round + 1}라운드 시작까지`} />
          )}
        </section>
      )}
      <p className="note">AI 대전 프로토타입 · 실시간 멀티플레이는 다음 단계</p>
    </main>
  );
}
