import type { Server, Socket } from 'socket.io';
import type { Ack, ClientToServer, ServerToClient } from '@/net/protocol';
import { RoomManager, type Result } from './rooms';

export interface SocketData { playerId?: string }
export type IO = Server<ClientToServer, ServerToClient, Record<string, never>, SocketData>;
type Sock = Socket<ClientToServer, ServerToClient, Record<string, never>, SocketData>;

/** 대기실에서 접속이 끊긴 사람을 자리에서 빼기까지 기다리는 시간 */
export const WAITING_GRACE_MS = 30_000;

const channel = (code: string) => `room:${code}`;
const LOBBY = 'lobby';

/** Socket.IO 서버에 방 기능(만들기 · 입장 · 대기실 설정)을 붙인다. */
export function attachRooms(io: IO, rooms = new RoomManager()) {
  /** 플레이어 id → 열려 있는 소켓 수 (같은 사람이 탭을 여러 개 열 수 있다) */
  const sockets = new Map<string, Set<string>>();

  /** 방 목록은 짧게 모아서 한 번에 보낸다 */
  let lobbyTimer: ReturnType<typeof setTimeout> | null = null;
  const lobbyChanged = () => {
    if (lobbyTimer) return;
    lobbyTimer = setTimeout(() => { lobbyTimer = null; io.to(LOBBY).emit('lobby:rooms', rooms.list()); }, 150);
  };

  const broadcast = (code: string) => {
    const room = rooms.rooms.get(code);
    if (room) io.to(channel(code)).emit('room:state', rooms.view(room));
    lobbyChanged();
  };

  const reply = <T extends object>(ack: unknown, r: Ack<T>) => { if (typeof ack === 'function') ack(r); };

  const enter = (socket: Sock, playerId: string, r: Result, ack: unknown) => {
    if (!r.ok) return reply(ack, { ok: false, error: r.error });
    for (const ch of socket.rooms) if (ch.startsWith('room:') && ch !== channel(r.room.code)) socket.leave(ch);
    socket.data.playerId = playerId;
    let set = sockets.get(playerId);
    if (!set) sockets.set(playerId, (set = new Set()));
    set.add(socket.id);
    socket.join(channel(r.room.code));
    reply(ack, { ok: true, code: r.room.code });
    broadcast(r.room.code);
  };

  const hostAction = (socket: Sock, ack: unknown, run: (playerId: string) => Result) => {
    const playerId = socket.data.playerId;
    if (!playerId) return reply(ack, { ok: false, error: '들어가 있는 방이 없어요.' });
    const r = run(playerId);
    if (!r.ok) return reply(ack, { ok: false, error: r.error });
    reply(ack, { ok: true });
    broadcast(r.room.code);
  };

  io.on('connection', (socket: Sock) => {
    socket.on('room:create', (p, ack) => {
      const prev = rooms.roomOf(String(p?.playerId ?? ''));
      const r = rooms.create(String(p?.playerId ?? ''), String(p?.name ?? ''));
      if (prev && prev.code !== (r.ok ? r.room.code : '')) broadcast(prev.code);
      enter(socket, String(p?.playerId ?? ''), r, ack);
    });

    socket.on('room:join', (p, ack) => {
      const playerId = String(p?.playerId ?? '');
      const prev = rooms.roomOf(playerId);
      const r = rooms.join(String(p?.code ?? ''), playerId, String(p?.name ?? ''));
      if (r.ok && prev && prev.code !== r.room.code) broadcast(prev.code);
      enter(socket, playerId, r, ack);
    });

    socket.on('room:leave', (ack) => {
      const playerId = socket.data.playerId;
      const code = playerId ? rooms.roomOf(playerId)?.code : undefined;
      if (playerId) rooms.leave(playerId);
      if (code) {
        socket.leave(channel(code));
        broadcast(code);
      }
      lobbyChanged();
      reply(ack, { ok: true });
    });

    socket.on('room:addAi', (ack) => hostAction(socket, ack, (id) => rooms.addAi(id)));
    socket.on('room:removeSeat', (seatId, ack) => hostAction(socket, ack, (id) => rooms.removeSeat(id, String(seatId))));
    socket.on('room:setAnonymous', (value, ack) => hostAction(socket, ack, (id) => rooms.setAnonymous(id, Boolean(value))));

    socket.on('lobby:watch', (on) => {
      if (on) {
        socket.join(LOBBY);
        socket.emit('lobby:rooms', rooms.list());
      } else socket.leave(LOBBY);
    });

    socket.on('disconnect', () => {
      const playerId = socket.data.playerId;
      if (!playerId) return;
      const set = sockets.get(playerId);
      set?.delete(socket.id);
      if (set && set.size > 0) return;
      sockets.delete(playerId);
      const room = rooms.disconnect(playerId);
      if (room) broadcast(room.code);
    });
  });

  const timer = setInterval(() => {
    const { changed, closed } = rooms.sweep(WAITING_GRACE_MS);
    for (const room of changed) broadcast(room.code);
    if (closed.length) lobbyChanged();
  }, 5_000);
  timer.unref?.();

  return { rooms, stop: () => clearInterval(timer) };
}
