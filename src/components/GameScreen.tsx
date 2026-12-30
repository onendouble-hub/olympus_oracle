'use client';

import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { currentPlayer, displayName, effectMs, legalCards } from '@/game';
import type { Bonus, BonusName, Card, GameState, PlayerId } from '@/game';
import { cardName } from './cardName';
import { FinalResult } from './FinalResult';
import { isMuted, onMuteChange, setMuted, sfx } from '@/audio/sfx';
import { GameTable, type Seat } from './GameTable';
import { PixelCard } from './PixelCard';

export const TURN_SECONDS = 10; // 승리 선언 · 카드 내기 제한 시간
const HURRY_SECONDS = 5; // 이 시간 아래로 남았는데 아직 안 골랐으면 재촉한다
export const TURN_RESULT_SECONDS = 3; // 턴 결과를 보여 주는 시간
export const ROUND_RESULT_SECONDS = 3; // 라운드 점수표를 보여 주는 시간
const MODE_TITLE = { zeus: 'ZEUS STRIKE!', heracles: 'HERO SMASH!', medusa: 'MEDUSA!', hermes: 'FALL!', normal: 'WIN!' } as const;
const MODE_COLOR = { zeus: '#FFD447', heracles: '#FFA05A', medusa: '#8CF0A8', hermes: '#FF4D3D', normal: '#FFF6DA' } as const;

/** 보너스마다: 표시할 카드 표식, 색, 한 단위 점수, 설명 */
const BONUS_INFO: Record<BonusName, { tag: string; color: string; unit: number; desc: (n: number) => string }> = {
  '왕의 공물': { tag: '13', color: '#FFD447', unit: 10, desc: (n) => `13 카드 ${n}장을 공물로 거둬들였어요` },
  '페르세우스의 일격': { tag: '1', color: '#BFE6FF', unit: 20, desc: () => '숫자 1로 메두사의 목을 베었어요' },
  '영웅의 결투': { tag: 'HERO', color: '#FFA05A', unit: 20, desc: (n) => `다른 헤라클레스 ${n}명을 결투에서 꺾었어요` },
  '아버지의 심판': { tag: 'ZEUS', color: '#FFD447', unit: 30, desc: (n) => `번개로 헤라클레스 ${n}장을 심판했어요` },
  '석화의 시선': { tag: 'MEDUSA', color: '#8CF0A8', unit: 20, desc: (n) => `헤라클레스 ${n}장을 돌로 만들었어요` },
  '신들의 석상': { tag: 'MEDUSA', color: '#8CF0A8', unit: 40, desc: () => '제우스를 돌로 만들었어요' },
  '거울의 저주': { tag: 'MIRROR', color: '#E8F4FF', unit: 20, desc: (n) => `다른 메두사 ${n}장이 거울에 비친 눈에 굳었어요` },
  '날개 꺾인 전령': { tag: 'HERMES', color: '#FF4D3D', unit: -30, desc: () => '모두 헤르메스… 먼저 낸 전령의 날개가 꺾였어요' },
};

/** 소리 켜기 · 끄기 (브라우저에 기억) */
export function MuteButton() {
  const [m, setM] = useState(false);
  useEffect(() => { setM(isMuted()); return onMuteChange(setM); }, []);
  return (
    <button type="button" className={`mute-btn mono${m ? ' off' : ''}`} aria-pressed={!m} aria-label={m ? '효과음 켜기' : '효과음 끄기'}
      onClick={() => { setMuted(!m); if (m) sfx.click(); }}>
      {m ? '♪ OFF' : '♪ ON'}
    </button>
  );
}

const CARD_PX = 64;
const GAP_PX = 6;

interface HandProps {
  cards: Card[];
  /** 고른 카드 id */
  picked?: string | null;
  /** 지금 고를 수 있는지 (내 차례) */
  active?: boolean;
  /** 낼 수 있는 카드인지 */
  legal?: (c: Card) => boolean;
  /** 고를 수 없는 카드를 흐리게 보여 줄지 (카드 내기 단계) */
  dim?: boolean;
  onPick?: (id: string | null) => void;
}

/**
 * 손패를 한 줄로 놓는다. 카드가 많아 화면 폭을 넘으면 서로 겹치게 해서 아래 영역 높이가 그대로다.
 * 손가락(또는 마우스)을 누른 채 좌우로 끌면 그 아래 카드가 들리고 크게 미리 보이며, 손을 떼면 그 카드를 고른다.
 * 겹친 좁은 카드도 정확히 고를 수 있다. 키보드로는 Tab 으로 옮기고 Enter 로 고른다.
 */
function Hand({ cards, picked = null, active = false, legal = () => false, dim = false, onPick }: HandProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [aim, setAim] = useState<number | null>(null);
  const dragging = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const n = cards.length;
  const step = n <= 1 || !w ? GAP_PX : Math.min(GAP_PX, Math.floor((w - n * CARD_PX) / (n - 1)));
  const total = n * CARD_PX + Math.max(0, n - 1) * step;
  const startX = (w - total) / 2;

  const indexAt = (clientX: number) => {
    const el = ref.current;
    if (!el || n === 0) return null;
    const x = clientX - el.getBoundingClientRect().left - startX;
    return Math.max(0, Math.min(n - 1, Math.floor(x / (CARD_PX + step))));
  };
  const usable = (c: Card | undefined) => !!c && active && legal(c);
  const choose = (i: number | null) => {
    const c = i === null ? undefined : cards[i];
    if (!c || !usable(c) || !onPick) return;
    onPick(picked === c.id ? null : c.id);
    sfx.select();
  };
  const moveAim = (i: number | null) => setAim((prev) => { if (i !== prev && i !== null) sfx.tick(); return i; });

  return (
    <div ref={ref} className={`hand${step < 0 ? ' fan' : ''}`} style={{ ['--step' as string]: `${step}px` }}
      onPointerDown={(e) => {
        if (e.button !== 0 || n === 0) return;
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        moveAim(indexAt(e.clientX));
      }}
      onPointerMove={(e) => { if (dragging.current) moveAim(indexAt(e.clientX)); }}
      onPointerUp={(e) => {
        if (!dragging.current) return;
        dragging.current = false;
        const i = indexAt(e.clientX);
        setAim(null);
        choose(i);
      }}
      onPointerCancel={() => { dragging.current = false; setAim(null); }}
    >
      {cards.map((c, i) => {
        const ok = usable(c);
        return (
          <button key={c.id} type="button" className={`hand-card${aim === i ? ' aim' : ''}`} tabIndex={active ? 0 : -1}
            aria-disabled={dim ? !ok : undefined} aria-pressed={picked === c.id}
            aria-label={cardName(c) + (dim && !ok ? ', 지금 낼 수 없음' : '')}
            // 마우스 · 터치는 위의 끌어서 고르기가 맡고, 키보드(Enter · Space)만 여기서 처리한다
            onClick={(e) => { if (e.detail === 0) choose(i); }}>
            <PixelCard card={c} />
          </button>
        );
      })}
      {aim !== null && cards[aim] && (
        // 미리 보기는 화면 밖으로 잘리지 않게 양 끝에서 멈춘다 (가로 128px)
        <div className="hand-preview" style={{ left: Math.round(Math.max(68, Math.min(w - 68, startX + aim * (CARD_PX + step) + CARD_PX / 2))) }} aria-hidden="true">
          <PixelCard card={cards[aim]} scale={4} />
          <span className={dim && !usable(cards[aim]) ? 'no' : ''}>
            {cardName(cards[aim])}{dim && !usable(cards[aim]) ? ' · 낼 수 없음' : active && legal(cards[aim]) ? ' · 손을 떼면 선택' : ''}
          </span>
        </div>
      )}
    </div>
  );
}

function BonusRow({ bonus, who, index }: { bonus: Bonus; who: string; index: number }) {
  const info = BONUS_INFO[bonus.name];
  const n = Math.max(1, Math.round(bonus.points / info.unit));
  return (
    <div className={`bonus-row${bonus.points < 0 ? ' minus' : ''}`} style={{ animationDelay: `${0.25 + index * 0.3}s`, ['--bc' as string]: info.color }}>
      <span className="bonus-tag mono">{info.tag}</span>
      <span className="bonus-text">
        <b>{bonus.name}</b>
        <small>{who} · {info.desc(n)}</small>
      </span>
      <strong className="bonus-pts mono">{bonus.points > 0 ? '+' : ''}{bonus.points}</strong>
    </div>
  );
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

/** 누구도 진행을 멈출 수 없으므로, 버튼 없이 남은 시간만 보여 준다. */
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

export interface GameScreenProps {
  game: GameState;
  me: PlayerId;
  /** 내 차례(승리 선언 · 카드 내기) 남은 초. 내 차례가 아니면 null */
  left: number | null;
  /** 턴 결과 · 라운드 결과 화면에서 다음으로 넘어가기까지 남은 초 */
  turnLeft: number | null;
  roundLeft: number | null;
  onBid: (value: number) => void;
  onPlay: (cardId: string) => void;
  /** 내 차례 시간이 다 됐을 때. 고른 것이 있으면 넘겨준다. */
  onExpire: (sel: { bid: number | null; pick: string | null }) => void;
  colorOf: (id: PlayerId) => string;
  /** 선언을 마친 사람 (숫자는 아직 숨김) */
  bidDone?: PlayerId[];
  /** 접속이 끊겨 AI 가 대신 두는 사람 */
  standIn?: PlayerId[];
  /** GAME OVER 아래에 놓을 버튼 */
  endActions: ReactNode;
  /** 게임 중 나가기. 확인 창에 보여 줄 안내 문구와 함께 */
  onExit?: () => void;
  exitNote?: string;
  footer?: ReactNode;
}

/** 게임 화면 (혼자 연습과 멀티플레이가 함께 쓴다). 진행은 바깥에서 하고, 여기서는 그리기와 입력만 맡는다. */
export function GameScreen(props: GameScreenProps) {
  const { game, me, left, turnLeft, roundLeft, onBid, onPlay, onExpire, colorOf, bidDone = [], standIn = [], endActions, footer, onExit, exitNote } = props;
  const [askExit, setAskExit] = useState(false);
  const [bid, setBid] = useState<number | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [introRound, setIntroRound] = useState<number | null>(null);

  const now = currentPlayer(game);
  const myTurn = game.phase === 'playing' && now?.id === me;
  const myBidPending = game.phase === 'bidding' && game.bids[me] === null && !bidDone.includes(me);
  const stepKey = `${game.round}-${game.turn}-${game.phase}-${game.currentPlays.length}`;

  // 단계가 바뀌면 고르던 것을 비운다
  useEffect(() => { setBid(null); setPick(null); }, [stepKey]);

  // 새 라운드가 시작되면 라운드 안내를 잠깐 띄운다
  useEffect(() => {
    if (!game.round || game.phase === 'gameOver') return;
    setIntroRound(game.round);
    sfx.roundStart();
    const id = setTimeout(() => setIntroRound(null), 1800);
    return () => clearTimeout(id);
  }, [game.round]);

  // 내 차례가 오면 알림음, 5초 아래로 남았는데 아직 안 골랐으면 1초마다 재촉음
  useEffect(() => { if (myTurn) sfx.myTurn(); }, [myTurn, stepKey]);
  useEffect(() => {
    if (left === null || left <= 0 || left >= HURRY_SECONDS) return;
    if ((myBidPending && bid === null) || (myTurn && !pick)) sfx.hurryTick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);

  // 턴 결과 판은 판정 연출이 끝난 뒤에 띄운다 (연출 중에는 테이블을 가리지 않는다)
  const result = game.phase === 'turnEnd' ? game.lastTurn : null;
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    setRevealed(false);
    if (!result) return;
    const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ids: ReturnType<typeof setTimeout>[] = [];
    const delay = reduce ? 0 : effectMs(result);
    ids.push(setTimeout(() => setRevealed(true), delay));
    // 보너스 줄이 하나씩 들어올 때마다 효과음
    result.bonuses.forEach((b, i) => ids.push(setTimeout(() => (b.points < 0 ? sfx.minus() : sfx.bonus(i)), delay + 250 + i * 300)));
    return () => ids.forEach(clearTimeout);
  }, [result]);

  // 시간이 다 되면 한 번만 알린다
  const expired = useRef('');
  const sel = useRef({ bid, pick });
  sel.current = { bid, pick };
  useEffect(() => {
    if (left !== 0 || !(myBidPending || myTurn) || expired.current === stepKey) return;
    expired.current = stepKey;
    onExpire(sel.current);
  }, [left, myBidPending, myTurn, stepKey, onExpire]);

  const hand = game.hands[me] ?? [];
  const legal = useMemo(() => (myTurn ? legalCards(hand, game.currentPlays) : []), [myTurn, hand, game.currentPlays]);
  const isLegal = (c: Card) => legal.some((x) => x.id === c.id);
  const hurry = left !== null && left < HURRY_SECONDS && ((myBidPending && bid === null) || (myTurn && !pick));

  const name = (id: string) => (id === me ? '나' : displayName(game, id, me));
  const seats: Seat[] = game.players.map((p) => ({ id: p.id, name: name(p.id), isMe: p.id === me }));
  const res = game.phase === 'turnEnd' ? game.lastTurn : null;
  const showAI = !game.anonymous;
  const inTurns = game.phase === 'playing' || game.phase === 'turnEnd';
  const bidLabel = (id: string) => game.bids[id] ?? (bidDone.includes(id) ? '✓' : '?');

  // 10라운드가 끝나면 게임 화면 대신 최종 결과 화면을 보여 준다
  if (game.phase === 'gameOver') {
    return (
      <main className="app">
        <FinalResult game={game} me={me} colorOf={colorOf} actions={endActions} />
        {footer}
      </main>
    );
  }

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
          <span className="hud-label">{game.phase === 'bidding' ? '승리 선언' : game.phase === 'roundEnd' ? '정산' : '턴'}</span>
          <b className="mono">{inTurns ? <>{game.turn}<small>/{game.round}</small></> : '–'}</b>
        </div>
        <div className="hud-score">
          <span className="hud-label">내 점수</span>
          <b className="mono">{game.scores[me]}</b>
        </div>
        <div className="hud-tools">
          <MuteButton />
          {onExit && <button type="button" className="exit-btn mono" onClick={() => { sfx.click(); setAskExit(true); }}>나가기</button>}
        </div>
      </header>

      {askExit && onExit && (
        <div className="modal-back" role="presentation" onClick={() => setAskExit(false)}>
          <div className="modal panel px" role="alertdialog" aria-modal="true" aria-labelledby="exit-title" onClick={(e) => e.stopPropagation()}>
            <b id="exit-title" className="title">게임에서 나갈까요?</b>
            <p className="note" style={{ fontSize: 14, margin: 0 }}>{exitNote ?? '진행 중인 게임에서 나가요.'}</p>
            <div className="modal-actions">
              <button type="button" className="btn ghost px" autoFocus onClick={() => setAskExit(false)}>계속하기</button>
              <button type="button" className="btn px danger" onClick={() => { setAskExit(false); onExit(); }}>나가기</button>
            </div>
          </div>
        </div>
      )}

      <div className="players" style={{ ['--n' as string]: game.players.length }}>
        {game.players.map((p) => (
          <div key={p.id} className={`pl px${p.id === me ? ' me' : ''}${now?.id === p.id ? ' turn' : ''}${res?.winner === p.id ? ' win' : ''}`}>
            <div className="av px" style={{ background: colorOf(p.id), color: p.id === me ? '#1B1C3A' : undefined }}>{name(p.id)[0]}</div>
            <span className="n">{name(p.id)}</span>
            <span className="s mono">{game.won[p.id]}/{bidLabel(p.id)}</span>
            {p.isAI && showAI && <span className="ai mono">AI</span>}
            {!p.isAI && standIn.includes(p.id) && <span className="ai mono" title="접속이 끊겨 AI가 대신 두는 중">AI</span>}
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
          <Hand cards={hand} />
          <div className={`bids${game.round >= 6 ? ' many' : ''}`} role="radiogroup" aria-label="승리 선언 수" style={{ ['--chips' as string]: Math.max(6, game.round + 1) }}>
            {Array.from({ length: game.round + 1 }, (_, n) => (
              <button key={n} type="button" role="radio" aria-checked={bid === n} className="chip px" disabled={!myBidPending} onClick={() => { setBid(n); sfx.select(); }}>{n}</button>
            ))}
          </div>
          <button type="button" className="btn px" disabled={!myBidPending || bid === null} onClick={() => { if (bid !== null) { sfx.bid(); onBid(bid); } }}>
            {myBidPending ? (bid === null ? '숫자를 고르세요' : `${bid}번 승리로 선언하기`) : '다른 플레이어를 기다리는 중'}
          </button>
        </section>
      )}

      {inTurns && (
        <section className={`lower${hurry ? ' hurry' : ''}`} aria-label="내 손패">
          {res && revealed && (
            <div className="panel over px" role="status">
              <b className="title mono" style={{ color: MODE_COLOR[res.judgement.mode] }}>{MODE_TITLE[res.judgement.mode]}</b>
              <div className="row"><span>승자 · {name(res.winner)} ({cardName(res.plays[res.judgement.winnerIndex].card)})</span><strong>+1승</strong></div>
              {res.bonuses.length > 0 && (
                <div className="bonus-list" aria-label="특수 규칙 보너스">
                  {res.bonuses.map((b, i) => <BonusRow key={i} bonus={b} who={name(b.player)} index={i} />)}
                </div>
              )}
              <AutoNext left={Math.min(TURN_RESULT_SECONDS, turnLeft ?? 0)} total={TURN_RESULT_SECONDS} label={game.turn >= game.round ? '라운드 정산까지' : '다음 턴까지'} />
            </div>
          )}
          <div className="hint"><strong>내 손패 {hand.length}장</strong>
            {hurry ? <span className="hurry-msg mono" role="alert">빨리 내세요!</span> : <span>승리 {game.won[me]} / 선언 {game.bids[me]}{myTurn ? ' · 내 차례' : ''}</span>}
          </div>
          {myTurn && left !== null && <TimeBar left={left} total={TURN_SECONDS} hurry={hurry} label="카드 내기" />}
          <Hand cards={hand} picked={pick} active={myTurn} legal={isLegal} dim onPick={setPick} />
          <button type="button" className="btn px" disabled={!myTurn || !pick} onClick={() => pick && onPlay(pick)}>
            {!myTurn ? (now ? `${name(now.id)} 차례` : '턴 결과 확인 중') : pick ? `${cardName(hand.find((c) => c.id === pick)!)} 내기` : '낼 카드를 고르세요'}
          </button>
        </section>
      )}

      {game.phase === 'roundEnd' && (
        <section className="panel px" aria-label={`${game.round}라운드 결과`}>
          <b className="title mono" style={{ color: 'var(--gold)' }}>ROUND {game.round} 결과</b>
          <p className="note" style={{ margin: 0 }}>{game.round}라운드 끝 · 총 {game.maxRounds}라운드 중 {game.maxRounds - game.round}라운드 남음</p>
          <table className="score-table">
            <thead><tr><th scope="col">플레이어</th><th scope="col">선언/승리</th><th scope="col">기본</th><th scope="col">보너스</th><th scope="col">총점</th></tr></thead>
            <tbody>
              {game.players.map((p) => {
                const r = game.history[game.history.length - 1].find((x) => x.player === p.id)!;
                return (
                  <tr key={p.id} className={p.id === me ? 'me' : ''}>
                    <th scope="row">{p.id === me ? `${p.name} (나)` : name(p.id)}{p.isAI && showAI ? ' · AI' : ''}</th>
                    <td>{r.bid}/{r.won}</td>
                    <td style={{ color: r.base < 0 ? 'var(--red)' : undefined }}>{r.base}</td>
                    <td style={{ color: r.bonus < 0 ? 'var(--red)' : undefined }}>{r.bonus}</td>
                    <td><b>{game.scores[p.id]}</b></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <AutoNext left={roundLeft ?? 0} total={ROUND_RESULT_SECONDS} label={`${game.round + 1}라운드 시작까지`} />
        </section>
      )}
      {footer}
    </main>
  );
}
