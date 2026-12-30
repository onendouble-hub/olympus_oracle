import type { MatchView } from '../game/match';
import type { Persona } from '../game/types';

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

/** 실시간 서버 경로: /parties/room/<방 코드>, /parties/lobby/main */
export const PARTY_ROOM = 'room';
export const PARTY_LOBBY = 'lobby';
export const LOBBY_NAME = 'main';

/** 대기실(방) 소켓으로 보내는 요청. id 가 있으면 같은 id 로 ack 가 돌아온다. */
export type RoomRequest =
  | { id?: number; type: 'addAi' }
  | { id?: number; type: 'removeSeat'; seatId: string }
  | { id?: number; type: 'setAnonymous'; value: boolean }
  | { id?: number; type: 'leave' }
  | { id?: number; type: 'start' }
  | { id?: number; type: 'bid'; value: number }
  | { id?: number; type: 'play'; cardId: string };

export type RoomMessage =
  /** you: 내 공개 자리 id, match: 진행 중이거나 막 끝난 게임 (내 손패만 들어 있다) */
  | { type: 'state'; room: RoomView; you: string | null; match: MatchView | null }
  | { type: 'ack'; id: number; ok: boolean; error?: string }
  /** 들어갈 수 없을 때. 받은 뒤 서버가 연결을 끊는다. */
  | { type: 'fatal'; error: string };

/** 로비 소켓으로 보내는 요청 */
export type LobbyRequest = { id: number; type: 'create'; playerId: string; name: string };

export type LobbyMessage =
  | { type: 'rooms'; rooms: RoomSummary[] }
  | { type: 'ack'; id: number; ok: boolean; code?: string; error?: string };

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
