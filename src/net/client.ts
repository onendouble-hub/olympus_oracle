'use client';

import PartySocket from 'partysocket';
import {
  LOBBY_NAME, PARTY_LOBBY, PARTY_ROOM,
  type LobbyMessage, type LobbyRequest, type RoomMessage, type RoomRequest,
} from './protocol';

/**
 * 브라우저 쪽 실시간 연결과 플레이어 정보.
 * 서버는 Cloudflare Worker(Durable Objects). 개발 중(npm run dev)에는 화면은 next dev,
 * 실시간 서버는 wrangler dev(8787번 포트)에서 따로 돈다.
 */
export function partyHost(): string {
  const fixed = process.env.NEXT_PUBLIC_PARTY_HOST;
  if (fixed) return fixed;
  if (process.env.NODE_ENV === 'development') return `${window.location.hostname}:8787`;
  return window.location.host;
}

/** 합집합 타입의 각 경우에서 id 를 뺀다 */
export type NoId<T> = T extends unknown ? Omit<T, 'id'> : never;

/** 요청에 번호를 붙여 보내고, 같은 번호의 응답(ack)을 Promise 로 받는다. */
function withAcks<Req extends { id?: number }, Ack extends { type: 'ack'; id: number }>(socket: PartySocket) {
  let seq = 0;
  const waiting = new Map<number, (r: Ack) => void>();
  socket.addEventListener('message', (e) => {
    try {
      const msg = JSON.parse(String(e.data));
      if (msg?.type === 'ack') { waiting.get(msg.id)?.(msg); waiting.delete(msg.id); }
    } catch { /* 무시 */ }
  });
  return (req: NoId<Req>, timeoutMs = 6000): Promise<Ack | { type: 'ack'; id: number; ok: false; error: string }> => {
    const id = ++seq;
    return new Promise((resolve) => {
      const t = setTimeout(() => { waiting.delete(id); resolve({ type: 'ack', id, ok: false, error: '서버 응답이 없어요. 잠시 뒤 다시 시도해 주세요.' }); }, timeoutMs);
      waiting.set(id, (r) => { clearTimeout(t); resolve(r); });
      socket.send(JSON.stringify({ ...req, id }));
    });
  };
}

export type RoomAck = Extract<RoomMessage, { type: 'ack' }>;
export type LobbyAck = Extract<LobbyMessage, { type: 'ack' }>;

export function connectRoom(code: string, playerId: string, name: string) {
  const socket = new PartySocket({ host: partyHost(), party: PARTY_ROOM, room: code, query: () => ({ playerId, name }) });
  return { socket, request: withAcks<RoomRequest, RoomAck>(socket) };
}

export function connectLobby() {
  const socket = new PartySocket({ host: partyHost(), party: PARTY_LOBBY, room: LOBBY_NAME });
  return { socket, request: withAcks<LobbyRequest, LobbyAck>(socket) };
}

/** 연결 상태를 구독한다. */
export function onConnection(socket: PartySocket, cb: (connected: boolean) => void): () => void {
  const on = () => cb(true);
  const off = () => cb(false);
  socket.addEventListener('open', on);
  socket.addEventListener('close', off);
  socket.addEventListener('error', off);
  cb(socket.readyState === WebSocket.OPEN);
  return () => { socket.removeEventListener('open', on); socket.removeEventListener('close', off); socket.removeEventListener('error', off); };
}

const ID_KEY = 'olympus.playerId';
const NAME_KEY = 'olympus.name';

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function write(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* 저장소를 못 쓰는 환경에서는 이번 탭에서만 유지 */ }
}

let memoryId: string | null = null;

export function getPlayerId(): string {
  const saved = read(ID_KEY) ?? memoryId;
  if (saved) return saved;
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  memoryId = id;
  write(ID_KEY, id);
  return id;
}

export function getSavedName(): string {
  return read(NAME_KEY) ?? '';
}

export function saveName(name: string) {
  write(NAME_KEY, name);
}
