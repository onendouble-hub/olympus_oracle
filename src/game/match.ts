import { aiBid, aiPlay } from './ai';
import { advance, createGame, currentPlayer, playCard, submitBid } from './engine';
import { legalCards } from './rules';
import { effectMs } from './timing';
import type { GameState, Player, PlayerId } from './types';

/**
 * 실시간 멀티플레이용 게임 진행기. 순수 함수만 써서 서버(Durable Object)에서 시간을 받아 돌린다.
 * - 승리 선언 · 카드 내기는 사람마다 10초. 시간이 지나면 서버가 대신 낸다.
 * - AI 자리와, 접속이 끊겨 AI 가 대신하는 자리는 잠깐 뒤 자동으로 둔다.
 * - 턴 결과 · 라운드 결과는 정해진 시간 뒤 다음으로 넘어간다.
 */

export const TIMING = {
  intro: 1800, // 라운드 안내
  turn: 10_000, // 승리 선언 · 카드 내기
  grace: 700, // 마감 직후 도착한 요청을 받아 주는 여유
  turnResult: 3000,
  roundResult: 3000,
  aiBidMin: 600,
  aiBidMax: 1600,
  aiPlay: 900,
} as const;

export interface MatchData {
  id: string;
  game: GameState;
  /** 승리 선언 단계가 열리는 시각 (라운드 안내가 끝나는 때) */
  introUntil: number;
  /** 사람이 내야 하는 마감 시각 (선언 단계: 모두, 카드 단계: 지금 차례) */
  deadline: number | null;
  /** 결과 화면에서 다음으로 넘어가는 시각 */
  stepAt: number | null;
  /** AI(또는 AI가 대신하는 사람)가 둘 시각 */
  aiAt: Record<PlayerId, number>;
}

export type MatchResult = { ok: true } | { ok: false; error: string };
const fail = (error: string): MatchResult => ({ ok: false, error });

export function startMatch(players: Player[], opts: { anonymous: boolean; now: number; seed?: number; rng?: () => number }): MatchData {
  const game = createGame({ players, anonymous: opts.anonymous, seed: opts.seed });
  const m: MatchData = { id: `m${opts.now.toString(36)}`, game, introUntil: 0, deadline: null, stepAt: null, aiAt: {} };
  scheduleBidding(m, opts.now, opts.rng ?? Math.random);
  return m;
}

function scheduleBidding(m: MatchData, now: number, rng: () => number) {
  m.introUntil = now + TIMING.intro;
  m.deadline = m.introUntil + TIMING.turn;
  m.stepAt = null;
  m.aiAt = {};
  for (const p of m.game.players) m.aiAt[p.id] = m.introUntil + TIMING.aiBidMin + Math.floor(rng() * (TIMING.aiBidMax - TIMING.aiBidMin));
}

function schedulePlay(m: MatchData, now: number) {
  const cur = currentPlayer(m.game);
  m.deadline = cur ? now + TIMING.turn : null;
  m.stepAt = null;
  m.aiAt = cur ? { [cur.id]: now + TIMING.aiPlay } : {};
}

function afterPlay(m: MatchData, now: number) {
  if (m.game.phase === 'turnEnd') {
    m.deadline = null; m.aiAt = {};
    // 판정 연출이 끝난 뒤 결과 판을 3초 보여 준다
    m.stepAt = now + effectMs(m.game.lastTurn) + TIMING.turnResult;
  } else schedulePlay(m, now);
}

export function bid(m: MatchData, player: PlayerId, value: number, now: number): MatchResult {
  const g = m.game;
  if (g.phase !== 'bidding') return fail('지금은 승리 선언 시간이 아니에요.');
  if (!g.players.some((p) => p.id === player)) return fail('이 게임의 플레이어가 아니에요.');
  if (g.bids[player] !== null) return fail('이미 선언했어요.');
  if (!Number.isInteger(value) || value < 0 || value > g.round) return fail(`0~${g.round} 사이로 선언해 주세요.`);
  m.game = submitBid(g, player, value);
  if (m.game.phase === 'playing') schedulePlay(m, now); // 모두 선언했으면 카드 단계 시작
  return { ok: true };
}

export function play(m: MatchData, player: PlayerId, cardId: string, now: number): MatchResult {
  const g = m.game;
  if (g.phase !== 'playing') return fail('지금은 카드를 낼 수 없어요.');
  if (currentPlayer(g)?.id !== player) return fail('내 차례가 아니에요.');
  const hand = g.hands[player] ?? [];
  if (!legalCards(hand, g.currentPlays).some((c) => c.id === cardId)) return fail('그 카드는 지금 낼 수 없어요.');
  m.game = playCard(g, player, cardId);
  afterPlay(m, now);
  return { ok: true };
}

/**
 * 시간을 now 까지 진행한다. auto 는 지금 자동으로 둘 자리(AI, 그리고 AI 가 대신하는 사람).
 * 무엇이든 바뀌었으면 true.
 */
export function tick(m: MatchData, now: number, auto: Set<PlayerId>, rng: () => number = Math.random): boolean {
  let changed = false;
  for (let guard = 0; guard < 200; guard++) {
    const g = m.game;
    if (g.phase === 'bidding') {
      const pending = g.players.filter((p) => g.bids[p.id] === null);
      const due = pending.filter((p) => (auto.has(p.id) && now >= (m.aiAt[p.id] ?? m.introUntil)) || (m.deadline !== null && now >= m.deadline + TIMING.grace));
      if (due.length === 0) break;
      for (const p of due) m.game = submitBid(m.game, p.id, aiBid(m.game, p.id, rng));
      changed = true;
      if (m.game.phase === 'playing') schedulePlay(m, now);
      continue;
    }
    if (g.phase === 'playing') {
      const cur = currentPlayer(g);
      if (!cur) break;
      const aiDue = auto.has(cur.id) && now >= (m.aiAt[cur.id] ?? 0);
      const late = m.deadline !== null && now >= m.deadline + TIMING.grace;
      if (!aiDue && !late) break;
      m.game = playCard(g, cur.id, aiPlay(g, cur.id, rng));
      afterPlay(m, now);
      changed = true;
      continue;
    }
    if (g.phase === 'turnEnd' || g.phase === 'roundEnd') {
      if (m.stepAt === null || now < m.stepAt) break;
      m.game = advance(g);
      changed = true;
      if (m.game.phase === 'playing') schedulePlay(m, now);
      else if (m.game.phase === 'bidding') scheduleBidding(m, now, rng);
      else if (m.game.phase === 'roundEnd' || m.game.phase === 'gameOver') {
        m.deadline = null; m.aiAt = {};
        m.stepAt = m.game.phase === 'roundEnd' ? now + TIMING.roundResult : null;
      }
      continue;
    }
    break; // gameOver
  }
  return changed;
}

/** 다음에 tick 해야 할 시각. 할 일이 없으면 null */
export function nextWakeAt(m: MatchData, auto: Set<PlayerId>): number | null {
  const g = m.game;
  const times: number[] = [];
  if (g.phase === 'bidding') {
    for (const p of g.players) if (g.bids[p.id] === null && auto.has(p.id)) times.push(m.aiAt[p.id] ?? m.introUntil);
    if (m.deadline !== null) times.push(m.deadline + TIMING.grace);
  } else if (g.phase === 'playing') {
    const cur = currentPlayer(g);
    if (cur && auto.has(cur.id)) times.push(m.aiAt[cur.id] ?? 0);
    if (m.deadline !== null) times.push(m.deadline + TIMING.grace);
  } else if (m.stepAt !== null) times.push(m.stepAt);
  return times.length ? Math.min(...times) : null;
}

/** 브라우저 하나에 보낼 게임 화면 데이터. 다른 사람 손패와 아직 공개되지 않은 선언은 숨긴다. */
export interface MatchView {
  id: string;
  game: GameState;
  me: PlayerId | null;
  introUntil: number;
  deadline: number | null;
  stepAt: number | null;
  serverNow: number;
  /** 이번 라운드에 선언을 마친 사람 */
  bidDone: PlayerId[];
  /** 접속이 끊겨 AI 가 대신 두는 사람 */
  standIn: PlayerId[];
}

export function viewFor(m: MatchData, viewer: PlayerId | null, now: number, standIn: PlayerId[] = []): MatchView {
  const src = m.game;
  const over = src.phase === 'gameOver';
  const hide = src.anonymous && !over;
  const g: GameState = {
    ...src,
    seed: 0,
    hands: Object.fromEntries(src.players.map((p) => [p.id, p.id === viewer ? src.hands[p.id] : []])),
    bids: src.phase === 'bidding'
      ? Object.fromEntries(src.players.map((p) => [p.id, p.id === viewer ? src.bids[p.id] : null]))
      : src.bids,
    players: src.players.map((p) => (hide && p.id !== viewer ? { id: p.id, name: p.alias ?? p.name, alias: p.alias, isAI: false } : p)),
  };
  return {
    id: m.id, game: g, me: viewer, introUntil: m.introUntil, deadline: m.deadline, stepAt: m.stepAt, serverNow: now,
    bidDone: src.phase === 'bidding' ? src.players.filter((p) => src.bids[p.id] !== null).map((p) => p.id) : [],
    standIn: hide ? [] : standIn,
  };
}
