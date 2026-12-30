import type { Persona } from '@/game/types';
import {
  CODE_ALPHABET, CODE_LENGTH, MAX_SEATS, cleanName, isValidCode, normalizeCode,
  type RoomStatus, type RoomSummary, type RoomView, type SeatKind,
} from '@/net/protocol';

/** 대기실 상태를 관리한다. 소켓과 분리해 두어 테스트하기 쉽게 했다. */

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
  /** 접속이 끊긴 시각(ms). 접속 중이면 undefined */
  disconnectedAt?: number;
}

export interface Room {
  code: string;
  status: RoomStatus;
  anonymous: boolean;
  hostId: string;
  seats: Seat[];
  createdAt: number;
}

export type Result = { ok: true; room: Room } | { ok: false; error: string };

const fail = (error: string): Result => ({ ok: false, error });

export class RoomManager {
  readonly rooms = new Map<string, Room>();
  /** 사람 플레이어 id → 들어가 있는 방 코드 */
  private readonly playerRoom = new Map<string, string>();
  private aiSeq = 0;

  constructor(private readonly rng: () => number = Math.random, private readonly now: () => number = Date.now) {}

  roomOf(playerId: string): Room | undefined {
    const code = this.playerRoom.get(playerId);
    return code ? this.rooms.get(code) : undefined;
  }

  create(playerId: string, rawName: string): Result {
    const name = cleanName(rawName);
    if (!playerId) return fail('플레이어 정보가 없어요. 새로고침해 주세요.');
    if (!name) return fail('닉네임을 입력해 주세요.');
    this.leave(playerId);
    const code = this.newCode();
    const room: Room = {
      code, status: 'waiting', anonymous: false, hostId: playerId, createdAt: this.now(),
      seats: [{ id: playerId, name, kind: 'human', connected: true }],
    };
    this.rooms.set(code, room);
    this.playerRoom.set(playerId, code);
    return { ok: true, room };
  }

  /** 방에 들어간다. 이미 그 방에 자리가 있으면 다시 접속한 것으로 처리한다. */
  join(rawCode: string, playerId: string, rawName: string): Result {
    const code = normalizeCode(rawCode);
    const name = cleanName(rawName);
    if (!playerId) return fail('플레이어 정보가 없어요. 새로고침해 주세요.');
    if (!isValidCode(code)) return fail('방 코드는 6자리예요.');
    const room = this.rooms.get(code);
    if (!room) return fail('그 코드의 방이 없어요.');

    const mine = room.seats.find((s) => s.id === playerId);
    if (mine) {
      mine.connected = true;
      mine.disconnectedAt = undefined;
      if (name && name !== mine.name) mine.name = this.uniqueName(room, name, playerId);
      return { ok: true, room };
    }

    if (!name) return fail('닉네임을 입력해 주세요.');
    if (room.status !== 'waiting') return fail('이미 게임이 시작된 방이에요.');
    if (room.seats.length >= MAX_SEATS) return fail(`자리가 다 찼어요 (최대 ${MAX_SEATS}명).`);

    this.leave(playerId);
    room.seats.push({ id: playerId, name: this.uniqueName(room, name, playerId), kind: 'human', connected: true });
    this.playerRoom.set(playerId, code);
    return { ok: true, room };
  }

  /** 방에서 나간다. 방이 남아 있으면 그 방을, 없어졌거나 원래 방이 없으면 null 을 돌려준다. */
  leave(playerId: string): Room | null {
    const room = this.roomOf(playerId);
    if (!room) return null;
    this.playerRoom.delete(playerId);
    room.seats = room.seats.filter((s) => s.id !== playerId);
    return this.afterHumanLeft(room);
  }

  /** 마지막 연결이 끊겼을 때. 자리는 잠시 남겨 둔다. */
  disconnect(playerId: string): Room | null {
    const room = this.roomOf(playerId);
    const seat = room?.seats.find((s) => s.id === playerId);
    if (!room || !seat) return null;
    seat.connected = false;
    seat.disconnectedAt = this.now();
    if (room.hostId === playerId) this.passHost(room);
    return room;
  }

  /** 대기실에서 오래 끊긴 사람을 내보낸다. 바뀐 방과 사라진 방 코드를 돌려준다. */
  sweep(graceMs: number): { changed: Room[]; closed: string[] } {
    const t = this.now();
    const changed: Room[] = [];
    const closed: string[] = [];
    for (const room of [...this.rooms.values()]) {
      if (room.status !== 'waiting') continue;
      const gone = room.seats.filter((s) => s.kind === 'human' && !s.connected && t - (s.disconnectedAt ?? t) >= graceMs);
      if (gone.length === 0) continue;
      for (const s of gone) this.playerRoom.delete(s.id);
      room.seats = room.seats.filter((s) => !gone.includes(s));
      if (this.afterHumanLeft(room)) changed.push(room);
      else closed.push(room.code);
    }
    return { changed, closed };
  }

  addAi(playerId: string): Result {
    const room = this.hostRoom(playerId);
    if ('error' in room) return room;
    const r = room.room;
    if (r.seats.length >= MAX_SEATS) return fail(`자리가 다 찼어요 (최대 ${MAX_SEATS}명).`);
    const used = new Set(r.seats.map((s) => s.name));
    const pick = AI_POOL.find((a) => !used.has(a.name)) ?? AI_POOL[this.aiSeq % AI_POOL.length];
    this.aiSeq += 1;
    r.seats.push({ id: `ai-${this.aiSeq}`, name: this.uniqueName(r, pick.name, ''), kind: 'ai', persona: pick.persona, connected: true });
    return { ok: true, room: r };
  }

  removeSeat(playerId: string, seatId: string): Result {
    const room = this.hostRoom(playerId);
    if ('error' in room) return room;
    const seat = room.room.seats.find((s) => s.id === seatId);
    if (!seat) return fail('그 자리를 찾을 수 없어요.');
    if (seat.kind !== 'ai') return fail('AI 자리만 뺄 수 있어요.');
    room.room.seats = room.room.seats.filter((s) => s.id !== seatId);
    return room;
  }

  setAnonymous(playerId: string, value: boolean): Result {
    const room = this.hostRoom(playerId);
    if ('error' in room) return room;
    room.room.anonymous = value;
    return room;
  }

  view(room: Room): RoomView {
    return {
      code: room.code,
      status: room.status,
      anonymous: room.anonymous,
      hostId: room.hostId,
      seats: room.seats.map((s) => ({
        id: s.id, name: s.name, kind: s.kind, persona: s.persona, connected: s.connected, host: s.id === room.hostId,
      })),
    };
  }

  /** 로비에 보여 줄 방 목록: 대기 중인 방 먼저, 그다음 최근에 만든 순 */
  list(): RoomSummary[] {
    return [...this.rooms.values()]
      .sort((a, b) => (a.status === b.status ? b.createdAt - a.createdAt : a.status === 'waiting' ? -1 : 1))
      .map((r) => ({
        code: r.code,
        host: r.seats.find((s) => s.id === r.hostId)?.name ?? '',
        players: r.seats.length,
        humans: r.seats.filter((s) => s.kind === 'human').length,
        max: MAX_SEATS,
        anonymous: r.anonymous,
        status: r.status,
      }));
  }

  private hostRoom(playerId: string): Result {
    const room = this.roomOf(playerId);
    if (!room) return fail('들어가 있는 방이 없어요.');
    if (room.hostId !== playerId) return fail('방장만 할 수 있어요.');
    if (room.status !== 'waiting') return fail('게임이 시작된 뒤에는 바꿀 수 없어요.');
    return { ok: true, room };
  }

  /** 사람이 한 명도 없으면 방을 닫고, 아니면 필요할 때 방장을 넘긴다. */
  private afterHumanLeft(room: Room): Room | null {
    if (!room.seats.some((s) => s.kind === 'human')) {
      this.rooms.delete(room.code);
      return null;
    }
    if (!room.seats.some((s) => s.id === room.hostId) || !room.seats.find((s) => s.id === room.hostId)?.connected) {
      this.passHost(room);
    }
    return room;
  }

  /** 접속 중인 사람에게 먼저, 없으면 남은 사람에게 방장을 넘긴다. */
  private passHost(room: Room) {
    const humans = room.seats.filter((s) => s.kind === 'human');
    const next = humans.find((s) => s.connected && s.id !== room.hostId)
      ?? humans.find((s) => s.id === room.hostId)
      ?? humans[0];
    if (next) room.hostId = next.id;
  }

  private uniqueName(room: Room, name: string, selfId: string): string {
    const taken = new Set(room.seats.filter((s) => s.id !== selfId).map((s) => s.name));
    if (!taken.has(name)) return name;
    for (let i = 2; ; i++) {
      const candidate = `${name.slice(0, 9)}${i}`;
      if (!taken.has(candidate)) return candidate;
    }
  }

  private newCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[Math.floor(this.rng() * CODE_ALPHABET.length)];
      if (!this.rooms.has(code)) return code;
    }
  }
}
