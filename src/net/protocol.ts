import type { Persona } from '@/game/types';

/** 실시간 멀티플레이 서버와 브라우저가 주고받는 메시지 형식 */

export const MAX_SEATS = 6;
export const MIN_PLAYERS = 2;
export const NAME_MAX = 10;
export const CODE_LENGTH = 6;
/** 방 코드에 쓰는 글자. 헷갈리는 0/O, 1/I/L 은 뺐다. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export type SeatKind = 'human' | 'ai';

export interface SeatView {
  id: string;
  name: string;
  kind: SeatKind;
  persona?: Persona;
  connected: boolean;
  host: boolean;
}

export type RoomStatus = 'waiting' | 'playing';

export interface RoomView {
  code: string;
  status: RoomStatus;
  anonymous: boolean;
  hostId: string;
  seats: SeatView[];
}

/** 로비의 방 목록 한 줄 */
export interface RoomSummary {
  code: string;
  host: string;
  players: number;
  humans: number;
  max: number;
  anonymous: boolean;
  status: RoomStatus;
}

export type Ack<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

export interface ClientToServer {
  'room:create': (p: { playerId: string; name: string }, ack: (r: Ack<{ code: string }>) => void) => void;
  'room:join': (p: { playerId: string; name: string; code: string }, ack: (r: Ack<{ code: string }>) => void) => void;
  'room:leave': (ack: (r: Ack) => void) => void;
  'room:addAi': (ack: (r: Ack) => void) => void;
  'room:removeSeat': (seatId: string, ack: (r: Ack) => void) => void;
  'room:setAnonymous': (value: boolean, ack: (r: Ack) => void) => void;
  /** 로비 화면에 있는 동안 방 목록을 받는다 */
  'lobby:watch': (on: boolean) => void;
}

export interface ServerToClient {
  'room:state': (room: RoomView) => void;
  'room:closed': (reason: string) => void;
  'lobby:rooms': (rooms: RoomSummary[]) => void;
}

/** 입력한 방 코드를 대문자로 바꾸고 쓰지 않는 글자를 지운다. */
export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
}

export function isValidCode(code: string): boolean {
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c));
}

/** 닉네임 앞뒤 공백을 지우고 길이를 자른다. 비어 있으면 빈 문자열. */
export function cleanName(input: string): string {
  return input.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
}
