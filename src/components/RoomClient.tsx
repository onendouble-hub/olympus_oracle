'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PERSONAS } from '@/game/ai';
import type { MatchView } from '@/game/match';
import { connectRoom, getPlayerId, getSavedName, onConnection, saveName, type NoId } from '@/net/client';
import { MatchClient } from './MatchClient';
import { MAX_SEATS, MIN_PLAYERS, NAME_MAX, cleanName, normalizeCode, type RoomMessage, type RoomRequest, type RoomView, type SeatView } from '@/net/protocol';

const SEAT_COLORS = ['#3479B4', '#A0692F', '#2F8A59', '#6A44A3', '#8E4A24', '#A63A5C'];

type Conn = ReturnType<typeof connectRoom>;

/** 대기실: 방 코드 공유, 자리 목록, 방장의 AI 추가 · 익명 모드 설정 */
export function RoomClient() {
  const router = useRouter();
  const params = useSearchParams();
  const code = normalizeCode(params.get('code') ?? '');

  const [me, setMe] = useState(''); // 내 공개 자리 id (서버가 알려 준다)
  const [match, setMatch] = useState<MatchView | null>(null);
  const [dismissed, setDismissed] = useState('');
  const [name, setName] = useState('');
  const [nick, setNick] = useState<string | null>(null); // 이 닉네임으로 접속한다
  const [room, setRoom] = useState<RoomView | null>(null);
  const [connected, setConnected] = useState(false);
  const [fatal, setFatal] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const conn = useRef<Conn | null>(null);

  useEffect(() => {
    const saved = getSavedName();
    setName(saved);
    setNick(saved || '');
  }, []);

  // 닉네임이 정해지면 방 서버에 접속한다. 끊기면 PartySocket 이 알아서 다시 붙는다.
  useEffect(() => {
    if (!nick || !code) return;
    const c = connectRoom(code, getPlayerId(), nick);
    conn.current = c;
    const onMsg = (e: MessageEvent) => {
      let msg: RoomMessage;
      try { msg = JSON.parse(String(e.data)); } catch { return; }
      if (msg.type === 'state') { setRoom(msg.room); setMe(msg.you ?? ''); setMatch(msg.match); }
      if (msg.type === 'fatal') { setFatal(msg.error); c.socket.close(); }
    };
    c.socket.addEventListener('message', onMsg);
    const off = onConnection(c.socket, setConnected);
    return () => { off(); c.socket.removeEventListener('message', onMsg); c.socket.close(); conn.current = null; };
  }, [code, nick]);

  const send = useCallback(async (req: NoId<RoomRequest>) => {
    const c = conn.current;
    if (!c) return { ok: false, error: '서버에 연결되어 있지 않아요.' };
    return c.request(req);
  }, []);

  const act = async (req: NoId<RoomRequest>) => {
    setError('');
    const r = await send(req);
    if (!r.ok) setError(r.error ?? '요청에 실패했어요.');
  };

  const leave = async () => {
    const c = conn.current;
    if (c) await c.request({ type: 'leave' }, 2000);
    router.push('/lobby');
  };

  const copyLink = async () => {
    const url = `${window.location.origin}/room?code=${code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('아래 주소를 복사해서 보내 주세요.', url);
    }
  };

  if (!code) {
    return (
      <main className="app">
        <section className="panel" role="alert" style={{ marginTop: 40 }}>
          <b className="title">방 코드가 없어요</b>
          <Link href="/lobby" className="btn px link-btn">로비로</Link>
        </section>
      </main>
    );
  }

  if (fatal) {
    return (
      <main className="app">
        <h1 className="room-head">방 {code || '?'}</h1>
        <section className="panel" role="alert">
          <b className="title">들어갈 수 없어요</b>
          <p className="note" style={{ fontSize: 14 }}>{fatal}</p>
          <Link href="/lobby" className="btn px link-btn">로비로</Link>
        </section>
      </main>
    );
  }

  if (nick === '') {
    const typed = cleanName(name);
    return (
      <main className="app">
        <h1 className="room-head">방 <span className="mono code-badge">{code}</span></h1>
        <form className="panel" onSubmit={(e) => { e.preventDefault(); if (typed) { saveName(typed); setNick(typed); } }}>
          <b className="title">닉네임을 정해 주세요</b>
          <label className="field">닉네임
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX} placeholder={`최대 ${NAME_MAX}자`} autoFocus />
          </label>
          <button type="submit" className="btn px" disabled={!typed}>입장</button>
        </form>
      </main>
    );
  }

  if (!room) {
    return <main className="app"><p className="note" style={{ marginTop: 40 }}>{connected ? '방에 들어가는 중…' : '서버에 연결하는 중…'}</p></main>;
  }

  // 진행 중인 게임(또는 막 끝난 게임 결과)이 있으면 게임 화면을 보여 준다
  if (match && match.me && (room.status === 'playing' || dismissed !== match.id)) {
    return <MatchClient view={match} send={send} onDismiss={() => setDismissed(match.id)} onExit={() => void leave()} />;
  }

  const isHost = room.hostId === me;
  const count = room.seats.length;
  const empty = MAX_SEATS - count;
  const canStart = count >= MIN_PLAYERS;

  return (
    <main className="app">
      <header className="room-top">
        <button type="button" className="btn ghost px small" onClick={leave}>나가기</button>
        <h1 className="room-head">대기실</h1>
        <span className="note" aria-live="polite">{connected ? `${count}/${MAX_SEATS}명` : '재연결 중…'}</span>
      </header>

      <section className="panel code-panel" aria-label="방 코드">
        <span className="note">방 코드</span>
        <b className="mono code-badge big">{room.code}</b>
        <button type="button" className="btn ghost px small" onClick={copyLink}>{copied ? '복사했어요' : '초대 링크 복사'}</button>
      </section>

      <section className="panel" aria-labelledby="seats-title">
        <b id="seats-title" className="title">자리</b>
        <ul className="seats">
          {room.seats.map((s, i) => (
            <SeatRow key={s.id} seat={s} index={i} me={me} canRemove={isHost && s.kind === 'ai'}
              onRemove={() => act({ type: 'removeSeat', seatId: s.id })} />
          ))}
          {Array.from({ length: empty }, (_, i) => (
            <li key={`empty-${i}`} className="seat empty">
              {isHost && i === 0
                ? <button type="button" className="add-ai" onClick={() => act({ type: 'addAi' })}>+ AI 추가</button>
                : <span>빈 자리</span>}
            </li>
          ))}
        </ul>
        <p className="note">빈 자리는 친구에게 초대 링크나 방 코드를 보내 채우세요.</p>
      </section>

      <section className="panel" aria-label="게임 설정">
        <label className="row" style={{ alignItems: 'center', fontWeight: 700 }}>
          <span>익명 모드 <span className="note">게임 중 가명 · 끝나면 공개</span></span>
          <input type="checkbox" checked={room.anonymous} disabled={!isHost}
            onChange={(e) => act({ type: 'setAnonymous', value: e.target.checked })}
            style={{ width: 24, height: 24 }} />
        </label>
        {!isHost && <p className="note">설정은 방장만 바꿀 수 있어요.</p>}
      </section>

      {error && <p className="err" role="alert">{error}</p>}

      <div className="room-bottom">
        {isHost ? (
          <>
            <button type="button" className="btn px" disabled={!canStart || !connected} onClick={() => act({ type: 'start' })}>게임 시작</button>
            <p className="note">
              {canStart ? `${count}명으로 시작해요. 빈 자리는 비워 둔 채로 진행돼요.` : `${MIN_PLAYERS}명 이상이어야 시작할 수 있어요. AI를 추가해 보세요.`}
            </p>
          </>
        ) : (
          <p className="note waiting-host">방장이 게임을 시작하기를 기다리는 중…</p>
        )}
      </div>
    </main>
  );
}

function SeatRow({ seat, index, me, canRemove, onRemove }: {
  seat: SeatView; index: number; me: string; canRemove: boolean; onRemove: () => void;
}) {
  const trait = seat.persona ? PERSONAS[seat.persona].trait.split(' · ')[0] : '';
  return (
    <li className={`seat${seat.id === me ? ' me' : ''}${seat.connected ? '' : ' off'}`}>
      <span className="avatar" style={{ background: SEAT_COLORS[index % SEAT_COLORS.length] }} aria-hidden>{seat.name.slice(0, 1)}</span>
      <span className="seat-name">
        {seat.name}
        {seat.id === me && <span className="tag me">나</span>}
        {seat.host && <span className="tag host">방장</span>}
        {seat.kind === 'ai' && <span className="tag ai">AI · {trait}</span>}
        {!seat.connected && <span className="tag off">연결 끊김</span>}
      </span>
      {canRemove && <button type="button" className="seat-x" onClick={onRemove} aria-label={`${seat.name} 빼기`}>빼기</button>}
    </li>
  );
}
