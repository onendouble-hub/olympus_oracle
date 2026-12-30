'use client';

import { io, type Socket } from 'socket.io-client';
import type { ClientToServer, ServerToClient } from './protocol';

/** 브라우저 쪽 소켓과 플레이어 정보. 탭이 바뀌어도 같은 사람으로 인식되도록 localStorage 에 둔다. */

export type GameSocket = Socket<ServerToClient, ClientToServer>;

let socket: GameSocket | null = null;

export function getSocket(): GameSocket {
  if (!socket) socket = io({ transports: ['websocket', 'polling'] });
  return socket;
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

/** 응답(ack)을 Promise 로 받는다. 서버가 답하지 않으면 시간 초과 오류를 돌려준다. */
export function request<R>(send: (ack: (r: R) => void) => void, timeoutMs = 6000): Promise<R | { ok: false; error: string }> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ ok: false, error: '서버 응답이 없어요. 잠시 뒤 다시 시도해 주세요.' }), timeoutMs);
    send((r) => { clearTimeout(t); resolve(r); });
  });
}

/** 연결 상태를 구독한다. */
export function onConnection(cb: (connected: boolean) => void): () => void {
  const s = getSocket();
  const on = () => cb(true);
  const off = () => cb(false);
  s.on('connect', on);
  s.on('disconnect', off);
  s.on('connect_error', off);
  cb(s.connected);
  return () => { s.off('connect', on); s.off('disconnect', off); s.off('connect_error', off); };
}
