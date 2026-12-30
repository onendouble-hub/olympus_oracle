import { type Connection, type ConnectionContext, Server, getServerByName } from 'partyserver';
import { LOBBY_NAME, type RoomMessage, type RoomRequest, type RoomSummary } from '../src/net/protocol';
import { type RoomData, RoomState } from '../src/server/rooms';

/** 대기실에서 접속이 끊긴 사람을 자리에서 빼기까지 기다리는 시간 */
export const WAITING_GRACE_MS = 30_000;

type ConnState = { playerId: string };

/** 방 하나 = Durable Object 하나. 이름이 곧 방 코드다. */
export class Room extends Server<Env> {
  static options = { hibernate: true };
  room: RoomState | null = null;

  async onStart() {
    const data = await this.ctx.storage.get<RoomData>('room');
    this.room = data ? new RoomState(data) : null;
  }

  /** 로비가 방을 만들 때 부른다 (RPC). */
  async init(hostId: string, name: string): Promise<{ ok: true; summary: RoomSummary & { createdAt: number } } | { ok: false; error: string }> {
    if (this.room) return { ok: false, error: '이미 있는 방 코드예요.' };
    const r = RoomState.create(this.name, hostId, name);
    if ('error' in r) return { ok: false, error: r.error };
    this.room = r;
    await this.save();
    await this.scheduleSweep();
    return { ok: true, summary: r.summary() };
  }

  async onConnect(conn: Connection<ConnState>, ctx: ConnectionContext) {
    const url = new URL(ctx.request.url);
    const playerId = url.searchParams.get('playerId') ?? '';
    const name = url.searchParams.get('name') ?? '';
    if (!this.room) return this.reject(conn, '그 코드의 방이 없어요.');
    const r = this.room.join(playerId, name);
    if (!r.ok) return this.reject(conn, r.error);
    conn.setState({ playerId });
    await this.changed();
  }

  async onMessage(conn: Connection<ConnState>, raw: string | ArrayBuffer | ArrayBufferView) {
    if (typeof raw !== 'string' || !this.room) return;
    let req: RoomRequest;
    try { req = JSON.parse(raw); } catch { return; }
    const playerId = conn.state?.playerId ?? '';
    const ack = (ok: boolean, error?: string) => { if (typeof req.id === 'number') this.send(conn, { type: 'ack', id: req.id, ok, error }); };

    if (req.type === 'leave') {
      this.room.leave(playerId);
      ack(true);
      conn.setState(null);
      await this.changed();
      return;
    }
    const r = req.type === 'addAi' ? this.room.addAi(playerId)
      : req.type === 'start' ? this.room.start(playerId)
      : req.type === 'bid' ? this.room.bid(playerId, Number(req.value))
      : req.type === 'play' ? this.room.play(playerId, String(req.cardId))
      : req.type === 'removeSeat' ? this.room.removeSeat(playerId, String(req.seatId))
      : req.type === 'setAnonymous' ? this.room.setAnonymous(playerId, Boolean(req.value))
      : { ok: false as const, error: '알 수 없는 요청이에요.' };
    ack(r.ok, r.ok ? undefined : r.error);
    if (r.ok) await this.changed();
  }

  async onClose(conn: Connection<ConnState>) {
    const playerId = conn.state?.playerId;
    if (!playerId || !this.room) return;
    // 같은 사람이 다른 탭으로 아직 붙어 있으면 끊긴 것으로 보지 않는다
    for (const other of this.getConnections<ConnState>()) {
      if (other.id !== conn.id && other.state?.playerId === playerId) return;
    }
    this.room.disconnect(playerId);
    await this.changed();
  }

  async onAlarm() {
    if (!this.room) return;
    const played = this.room.tick();
    const swept = this.room.sweep(WAITING_GRACE_MS);
    if (played || swept) await this.changed();
    else await this.scheduleSweep();
  }

  /** 상태가 바뀌었을 때: 저장 → 모두에게 알림 → 로비 목록 갱신. 사람이 없으면 방을 닫는다. */
  private async changed() {
    const room = this.room;
    if (!room) return;
    const lobby = await getServerByName(this.env.Lobby, LOBBY_NAME);
    if (!room.hasHumans) {
      this.room = null;
      await this.ctx.storage.deleteAll();
      for (const c of this.getConnections()) c.close(1000, 'closed');
      await lobby.remove(this.name);
      return;
    }
    await this.save();
    await this.scheduleSweep();
    // 사람마다 자기 손패만 들어 있는 화면을 따로 보낸다
    const view = room.view();
    for (const c of this.getConnections<ConnState>()) {
      const pid = c.state?.playerId;
      if (!pid) continue;
      this.send(c, { type: 'state', room: view, you: room.pubOf(pid), match: room.matchViewFor(pid) });
    }
    await lobby.update(room.summary());
  }

  private async save() {
    if (this.room) await this.ctx.storage.put('room', this.room.data);
  }

  /** 다음 할 일(게임 진행 · AI 대신 · 끊긴 사람 정리) 시각에 알람을 맞춘다 */
  private async scheduleSweep() {
    const at = this.room?.wakeAt(WAITING_GRACE_MS);
    if (at) await this.ctx.storage.setAlarm(at);
    else await this.ctx.storage.deleteAlarm();
  }

  private send(conn: Connection, msg: RoomMessage) {
    conn.send(JSON.stringify(msg));
  }

  private reject(conn: Connection, error: string) {
    this.send(conn, { type: 'fatal', error });
    conn.close(4000, 'rejected');
  }
}
