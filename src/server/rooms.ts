import type { Persona } from '../game/types';
import {
  CODE_ALPHABET, CODE_LENGTH, MAX_SEATS, cleanName,
  type RoomStatus, type RoomSummary, type RoomView, type SeatKind,
} from '../net/protocol';

/**
 * 방 하나의 대기실 상태. Cloudflare Durable Object(방 하나 = 객체 하나) 안에서 쓰고,
 * 저장소에 그대로 넣었다 꺼낼 수 있도록 데이터(RoomData)와 동작을 나눴다.
 */

export const AI_POOL: { name: string; persona: Persona }[] = [
  { name: '아테나', persona: 'athena' },
  { name: '아레스', persona: 'ares' },
  { name: '디오니소스', persona: 'dionysus' },
  { name: '아폴론', persona: 'apollo' },
  { name: '아르테미스', persona: 'athena' },
];

export interface Seat {
  id: string;
  name: string;
  kind: SeatKind;
  persona?: Persona;
  connected: boolean;
  /** 접속이 끊긴 시각(ms). 접속 중이면 없음 */
  disconnectedAt?: number;
}

export interface RoomData {
  code: string;
  status: RoomStatus;
  anonymous: boolean;
  hostId: string;
  seats: Seat[];
  createdAt: number;
  aiSeq: number;
}

export type Result = { ok: true } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const OK: Result = { ok: true };

export class RoomState {
  constructor(public data: RoomData, private readonly now: () => number = Date.now) {}

  /** 새 방. 방장 자리는 만들어 두되, 실제로 접속하기 전까지는 끊긴 상태로 둔다. */
  static create(code: string, hostId: string, rawName: string, now: () => number = Date.now): RoomState | { error: string } {
    const name = cleanName(rawName);
    if (!hostId) return { error: '플레이어 정보가 없어요. 새로고침해 주세요.' };
    if (!name) return { error: '닉네임을 입력해 주세요.' };
    const t = now();
    return new RoomState({
      code, status: 'waiting', anonymous: false, hostId, createdAt: t, aiSeq: 0,
      seats: [{ id: hostId, name, kind: 'human', connected: false, disconnectedAt: t }],
    }, now);
  }

  get seats() { return this.data.seats; }
  get hasHumans() { return this.data.seats.some((s) => s.kind === 'human'); }
  isSeated(playerId: string) { return this.data.seats.some((s) => s.id === playerId); }

  /** 들어온다. 이미 자리가 있으면 다시 접속한 것으로 처리한다. */
  join(playerId: string, rawName: string): Result {
    const name = cleanName(rawName);
    if (!playerId) return fail('플레이어 정보가 없어요. 새로고침해 주세요.');
    const mine = this.data.seats.find((s) => s.id === playerId);
    if (mine) {
      mine.connected = true;
      delete mine.disconnectedAt;
      if (name && name !== mine.name) mine.name = this.uniqueName(name, playerId);
      if (!this.connectedHost()) this.passHost();
      return OK;
    }
    if (!name) return fail('닉네임을 입력해 주세요.');
    if (this.data.status !== 'waiting') return fail('이미 게임이 시작된 방이에요.');
    if (this.data.seats.length >= MAX_SEATS) return fail(`자리가 다 찼어요 (최대 ${MAX_SEATS}명).`);
    this.data.seats.push({ id: playerId, name: this.uniqueName(name, playerId), kind: 'human', connected: true });
    if (!this.connectedHost()) this.passHost();
    return OK;
  }

  leave(playerId: string) {
    this.data.seats = this.data.seats.filter((s) => s.id !== playerId);
    if (this.hasHumans && (this.data.hostId === playerId || !this.connectedHost())) this.passHost();
  }

  /** 마지막 연결이 끊겼을 때. 자리는 잠시 남겨 둔다. */
  disconnect(playerId: string) {
    const seat = this.data.seats.find((s) => s.id === playerId);
    if (!seat) return;
    seat.connected = false;
    seat.disconnectedAt = this.now();
    if (this.data.hostId === playerId) this.passHost();
  }

  /** 대기실에서 오래 끊긴 사람을 내보낸다. 바뀌었으면 true */
  sweep(graceMs: number): boolean {
    if (this.data.status !== 'waiting') return false;
    const t = this.now();
    const gone = this.data.seats.filter((s) => s.kind === 'human' && !s.connected && t - (s.disconnectedAt ?? t) >= graceMs);
    if (gone.length === 0) return false;
    for (const s of gone) this.leave(s.id);
    return true;
  }

  /** 다음에 sweep 해야 할 시각. 끊긴 사람이 없으면 null */
  nextSweepAt(graceMs: number): number | null {
    const times = this.data.seats.filter((s) => s.kind === 'human' && !s.connected).map((s) => (s.disconnectedAt ?? this.now()) + graceMs);
    return times.length ? Math.min(...times) : null;
  }

  addAi(playerId: string): Result {
    const bad = this.checkHost(playerId);
    if (bad) return bad;
    if (this.data.seats.length >= MAX_SEATS) return fail(`자리가 다 찼어요 (최대 ${MAX_SEATS}명).`);
    const used = new Set(this.data.seats.map((s) => s.name));
    const pick = AI_POOL.find((a) => !used.has(a.name)) ?? AI_POOL[this.data.aiSeq % AI_POOL.length];
    this.data.aiSeq += 1;
    this.data.seats.push({ id: `ai-${this.data.aiSeq}`, name: this.uniqueName(pick.name, ''), kind: 'ai', persona: pick.persona, connected: true });
    return OK;
  }

  removeSeat(playerId: string, seatId: string): Result {
    const bad = this.checkHost(playerId);
    if (bad) return bad;
    const seat = this.data.seats.find((s) => s.id === seatId);
    if (!seat) return fail('그 자리를 찾을 수 없어요.');
    if (seat.kind !== 'ai') return fail('AI 자리만 뺄 수 있어요.');
    this.data.seats = this.data.seats.filter((s) => s.id !== seatId);
    return OK;
  }

  setAnonymous(playerId: string, value: boolean): Result {
    const bad = this.checkHost(playerId);
    if (bad) return bad;
    this.data.anonymous = value;
    return OK;
  }

  view(): RoomView {
    const d = this.data;
    return {
      code: d.code, status: d.status, anonymous: d.anonymous, hostId: d.hostId,
      seats: d.seats.map((s) => ({ id: s.id, name: s.name, kind: s.kind, persona: s.persona, connected: s.connected, host: s.id === d.hostId })),
    };
  }

  summary(): RoomSummary & { createdAt: number } {
    const d = this.data;
    return {
      code: d.code,
      host: d.seats.find((s) => s.id === d.hostId)?.name ?? '',
      players: d.seats.length,
      humans: d.seats.filter((s) => s.kind === 'human').length,
      max: MAX_SEATS,
      anonymous: d.anonymous,
      status: d.status,
      createdAt: d.createdAt,
    };
  }

  private checkHost(playerId: string): Result | null {
    if (!this.isSeated(playerId)) return fail('들어가 있는 방이 없어요.');
    if (this.data.hostId !== playerId) return fail('방장만 할 수 있어요.');
    if (this.data.status !== 'waiting') return fail('게임이 시작된 뒤에는 바꿀 수 없어요.');
    return null;
  }

  private connectedHost() {
    return this.data.seats.find((s) => s.id === this.data.hostId && s.connected);
  }

  /** 접속 중인 사람에게 먼저, 없으면 남은 사람에게 방장을 넘긴다. */
  private passHost() {
    const humans = this.data.seats.filter((s) => s.kind === 'human');
    const next = humans.find((s) => s.connected && s.id !== this.data.hostId)
      ?? humans.find((s) => s.connected)
      ?? humans.find((s) => s.id === this.data.hostId)
      ?? humans[0];
    if (next) this.data.hostId = next.id;
  }

  private uniqueName(name: string, selfId: string): string {
    const taken = new Set(this.data.seats.filter((s) => s.id !== selfId).map((s) => s.name));
    if (!taken.has(name)) return name;
    for (let i = 2; ; i++) {
      const candidate = `${name.slice(0, 9)}${i}`;
      if (!taken.has(candidate)) return candidate;
    }
  }
}

/** 로비가 들고 있는 방 목록 */
export class LobbyRegistry {
  constructor(public rooms: Record<string, RoomSummary & { createdAt: number }> = {}, private readonly rng: () => number = Math.random) {}

  newCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[Math.floor(this.rng() * CODE_ALPHABET.length)];
      if (!this.rooms[code]) return code;
    }
  }

  upsert(s: RoomSummary & { createdAt: number }) { this.rooms[s.code] = s; }
  remove(code: string) { delete this.rooms[code]; }

  /** 대기 중인 방 먼저, 그다음 최근에 만든 순 */
  list(): RoomSummary[] {
    return Object.values(this.rooms)
      .sort((a, b) => (a.status === b.status ? b.createdAt - a.createdAt : a.status === 'waiting' ? -1 : 1))
      .map(({ createdAt: _c, ...rest }) => rest);
  }
}
