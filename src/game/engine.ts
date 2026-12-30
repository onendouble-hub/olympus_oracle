import { buildDeck, createRng, shuffle } from './deck';
import { baseScore, canPlay, judge, turnBonuses } from './rules';
import type { Card, GameState, Player, PlayerId, RoundScore } from './types';

export const MAX_ROUNDS = 10;
const ALIASES = ['올빼미', '월계수', '항아리', '투구', '리라', '올리브', '방패', '포도'];

export interface NewGameOptions {
  players: Player[];
  seed?: number;
  anonymous?: boolean;
  maxRounds?: number;
}

const clone = <T>(v: T): T => structuredClone(v);
const byPlayers = <T>(players: Player[], v: T): Record<PlayerId, T> => Object.fromEntries(players.map((p) => [p.id, v]));

export function createGame(opts: NewGameOptions): GameState {
  const { players } = opts;
  if (players.length < 2 || players.length > 6) throw new Error('인원은 2~6명이어야 해요');
  const seed = opts.seed ?? Math.floor(Math.random() * 2 ** 31);
  const rng = createRng(seed);
  const anonymous = !!opts.anonymous;
  const aliases = shuffle(ALIASES, rng);
  const ps = players.map((p, i) => ({ ...p, alias: anonymous ? aliases[i] : undefined }));
  const state: GameState = {
    players: ps,
    maxRounds: opts.maxRounds ?? MAX_ROUNDS,
    round: 0,
    startSeat: Math.floor(rng() * ps.length),
    phase: 'bidding',
    hands: byPlayers(ps, [] as Card[]),
    bids: byPlayers(ps, null as number | null),
    won: byPlayers(ps, 0),
    roundBonus: byPlayers(ps, 0),
    scores: byPlayers(ps, 0),
    leader: 0,
    turn: 0,
    currentPlays: [],
    lastTurn: null,
    history: [],
    anonymous,
    seed,
  };
  return startRound(state);
}

/** 다음 라운드를 시작한다. n라운드에는 각자 n장을 받는다. */
export function startRound(prev: GameState): GameState {
  const s = clone(prev);
  s.round += 1;
  if (s.round > 1) s.startSeat = (s.startSeat + 1) % s.players.length;
  const rng = createRng(s.seed + s.round * 7919);
  const deck = shuffle(buildDeck(s.players.length), rng);
  s.players.forEach((p, i) => { s.hands[p.id] = deck.slice(i * s.round, (i + 1) * s.round); });
  s.players.forEach((p) => { s.bids[p.id] = null; s.won[p.id] = 0; s.roundBonus[p.id] = 0; });
  s.phase = 'bidding';
  s.leader = s.startSeat;
  s.turn = 1;
  s.currentPlays = [];
  s.lastTurn = null;
  return s;
}

export function submitBid(prev: GameState, player: PlayerId, bid: number): GameState {
  if (prev.phase !== 'bidding') throw new Error('지금은 승리 선언 시간이 아니에요');
  if (!Number.isInteger(bid) || bid < 0 || bid > prev.round) throw new Error(`0~${prev.round} 사이로 선언해야 해요`);
  const s = clone(prev);
  s.bids[player] = bid;
  if (s.players.every((p) => s.bids[p.id] !== null)) s.phase = 'playing';
  return s;
}

/** 지금 카드를 낼 차례인 플레이어 */
export function currentPlayer(s: GameState): Player | null {
  if (s.phase !== 'playing') return null;
  return s.players[(s.leader + s.currentPlays.length) % s.players.length];
}

export function playCard(prev: GameState, player: PlayerId, cardId: string): GameState {
  const now = currentPlayer(prev);
  if (!now || now.id !== player) throw new Error('지금은 이 플레이어의 차례가 아니에요');
  const hand = prev.hands[player];
  const card = hand.find((c) => c.id === cardId);
  if (!card) throw new Error('손에 없는 카드예요');
  if (!canPlay(card, hand, prev.currentPlays)) throw new Error('기준 무늬를 따라 내야 해요');

  const s = clone(prev);
  s.hands[player] = s.hands[player].filter((c) => c.id !== cardId);
  s.currentPlays.push({ player, card });

  if (s.currentPlays.length === s.players.length) {
    const judgement = judge(s.currentPlays);
    const winner = s.currentPlays[judgement.winnerIndex].player;
    const bonuses = turnBonuses(s.currentPlays, judgement);
    s.won[winner] += 1;
    bonuses.forEach((b) => { s.roundBonus[b.player] += b.points; });
    s.lastTurn = { plays: s.currentPlays, judgement, winner, bonuses };
    s.phase = 'turnEnd';
  }
  return s;
}

/** 턴 결과를 보여 준 뒤 다음 턴으로, 마지막 턴이었다면 라운드 정산으로 넘어간다. */
export function advance(prev: GameState): GameState {
  if (prev.phase === 'turnEnd') {
    const s = clone(prev);
    const winner = s.lastTurn!.winner;
    s.currentPlays = [];
    if (s.players.every((p) => s.hands[p.id].length === 0)) return finishRound(s);
    s.leader = s.players.findIndex((p) => p.id === winner);
    s.turn += 1;
    s.phase = 'playing';
    return s;
  }
  if (prev.phase === 'roundEnd') return startRound(prev);
  return prev;
}

function finishRound(s: GameState): GameState {
  const scores: RoundScore[] = s.players.map((p) => {
    const bid = s.bids[p.id] ?? 0;
    const won = s.won[p.id];
    const base = baseScore(bid, won, s.round);
    const bonus = s.roundBonus[p.id];
    return { player: p.id, bid, won, base, bonus, total: base + bonus };
  });
  scores.forEach((r) => { s.scores[r.player] += r.total; });
  s.history.push(scores);
  s.phase = s.round >= s.maxRounds ? 'gameOver' : 'roundEnd';
  return s;
}

/** 최종 순위 (점수 높은 순, 같으면 공동 순위) */
export function ranking(s: GameState): { player: Player; score: number; rank: number }[] {
  const rows = s.players.map((p) => ({ player: p, score: s.scores[p.id] })).sort((a, b) => b.score - a.score);
  return rows.map((r) => ({ ...r, rank: rows.findIndex((x) => x.score === r.score) + 1 }));
}

/** 화면에 보여 줄 이름. 익명 모드에서는 게임이 끝날 때까지 가명을 쓴다. */
export function displayName(s: GameState, id: PlayerId, viewer?: PlayerId): string {
  const p = s.players.find((x) => x.id === id);
  if (!p) return '?';
  if (s.anonymous && s.phase !== 'gameOver' && id !== viewer) return p.alias ?? p.name;
  return p.name;
}
