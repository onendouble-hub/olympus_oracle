import { type Connection, Server, getServerByName } from 'partyserver';
import type { LobbyMessage, LobbyRequest, RoomSummary } from '../src/net/protocol';
import { LobbyRegistry } from '../src/server/rooms';

/** 로비 Durable Object 하나가 열린 방 목록을 들고, 새 방 코드를 나눠 준다. */
export class Lobby extends Server<Env> {
  static options = { hibernate: true };
  registry = new LobbyRegistry();

  async onStart() {
    this.registry = new LobbyRegistry((await this.ctx.storage.get<LobbyRegistry['rooms']>('rooms')) ?? {});
  }

  onConnect(conn: Connection) {
    this.send(conn, { type: 'rooms', rooms: this.registry.list() });
  }

  async onMessage(conn: Connection, raw: string | ArrayBuffer | ArrayBufferView) {
    if (typeof raw !== 'string') return;
    let req: LobbyRequest;
    try { req = JSON.parse(raw); } catch { return; }
    if (req.type !== 'create') return;
    const code = this.registry.newCode();
    const room = await getServerByName(this.env.Room, code);
    const r = await room.init(String(req.playerId ?? ''), String(req.name ?? ''));
    if (!r.ok) return this.send(conn, { type: 'ack', id: req.id, ok: false, error: r.error });
    await this.update(r.summary);
    this.send(conn, { type: 'ack', id: req.id, ok: true, code });
  }

  /** 방이 바뀌었을 때 방 Durable Object 가 부른다 (RPC). */
  async update(summary: RoomSummary & { createdAt: number }) {
    this.registry.upsert(summary);
    await this.persist();
  }

  async remove(code: string) {
    this.registry.remove(code);
    await this.persist();
  }

  private async persist() {
    await this.ctx.storage.put('rooms', this.registry.rooms);
    this.broadcast(JSON.stringify({ type: 'rooms', rooms: this.registry.list() } satisfies LobbyMessage));
  }

  private send(conn: Connection, msg: LobbyMessage) {
    conn.send(JSON.stringify(msg));
  }
}
