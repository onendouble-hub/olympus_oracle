'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { connectLobby, getPlayerId, getSavedName, onConnection } from '@/net/client';
import { CODE_LENGTH, isValidCode, normalizeCode, type LobbyMessage, type RoomSummary } from '@/net/protocol';

/** 로비: 방 만들기, 코드로 입장, 열린 방 목록, 혼자 연습 */
export default function Lobby() {
  const router = useRouter();
  const [nick, setNick] = useState('');
  const [code, setCode] = useState('');
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [bots, setBots] = useState(3);
  const [anon, setAnon] = useState(false);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lobby = useRef<ReturnType<typeof connectLobby> | null>(null);

  useEffect(() => {
    const saved = getSavedName();
    if (!saved) { router.replace('/'); return; }
    setNick(saved);
    const c = connectLobby();
    lobby.current = c;
    const onMsg = (e: MessageEvent) => {
      let msg: LobbyMessage;
      try { msg = JSON.parse(String(e.data)); } catch { return; }
      if (msg.type === 'rooms') setRooms(msg.rooms);
    };
    c.socket.addEventListener('message', onMsg);
    const off = onConnection(c.socket, setConnected);
    return () => { off(); c.socket.removeEventListener('message', onMsg); c.socket.close(); lobby.current = null; };
  }, [router]);

  const createRoom = async () => {
    const c = lobby.current;
    if (!c) return;
    setBusy(true); setError('');
    const r = await c.request({ type: 'create', playerId: getPlayerId(), name: nick });
    setBusy(false);
    if (r.ok && 'code' in r && r.code) router.push(`/room?code=${r.code}`);
    else setError(r.error ?? '방을 만들지 못했어요.');
  };
  const joinRoom = (code: string) => router.push(`/room?code=${code}`);

  const practice = () => {
    const q = new URLSearchParams({ name: nick || '나', bots: String(bots), anon: anon ? '1' : '0' });
    router.push(`/play?${q.toString()}`);
  };

  if (!nick) return <main className="app" />;

  return (
    <main className="app">
      <header className="lobby-top">
        <Link href="/" className="mono lobby-mark">OLYMPUS</Link>
        <Link href="/" className="nick-chip" aria-label={`닉네임 ${nick}, 바꾸기`}>
          <span className="dot" aria-hidden="true" />{nick}<span className="change">바꾸기</span>
        </Link>
      </header>

      <section className="panel" aria-labelledby="new-title">
        <b id="new-title" className="title">새 게임</b>
        <button type="button" className="btn px" onClick={createRoom} disabled={busy || !connected}>방 만들기</button>
        <form className="join-row" onSubmit={(e) => { e.preventDefault(); if (isValidCode(code)) joinRoom(code); else setError(`방 코드 ${CODE_LENGTH}자리를 입력해 주세요.`); }}>
          <input className="code-input" value={code} onChange={(e) => setCode(normalizeCode(e.target.value))}
            placeholder="방 코드" aria-label="방 코드" autoCapitalize="characters" spellCheck={false} />
          <button type="submit" className="btn ghost px" disabled={busy || !connected || code.length !== CODE_LENGTH}>코드로 입장</button>
        </form>
        {error && <p className="err" role="alert">{error}</p>}
      </section>

      <section className="panel" aria-labelledby="open-title">
        <div className="panel-head">
          <b id="open-title" className="title">열린 방</b>
          <span className="note" aria-live="polite">{connected ? (rooms ? `${rooms.length}개` : '불러오는 중…') : '서버에 연결하는 중…'}</span>
        </div>
        {rooms && rooms.length === 0 && <p className="note empty-rooms">아직 열린 방이 없어요. 방을 만들어 친구를 불러 보세요.</p>}
        {rooms && rooms.length > 0 && (
          <ul className="room-list">
            {rooms.map((r) => {
              const full = r.players >= r.max, playing = r.status !== 'waiting';
              return (
                <li key={r.code} className="room-item">
                  <div className="room-info">
                    <span className="room-host">{r.host}의 방</span>
                    <span className="room-meta">
                      <span className="mono room-code">{r.code}</span>
                      <span className="pips" aria-label={`${r.players}/${r.max}명`}>
                        {Array.from({ length: r.max }, (_, i) => <i key={i} className={i < r.players ? 'on' : ''} />)}
                      </span>
                      {r.anonymous && <span className="tag">익명</span>}
                    </span>
                  </div>
                  <button type="button" className="btn px small" disabled={busy || !connected || full || playing}
                    onClick={() => joinRoom(r.code)}>
                    {playing ? '게임 중' : full ? '꽉 참' : '입장'}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="panel" aria-labelledby="solo-title">
        <b id="solo-title" className="title">혼자 연습</b>
        <label className="field">AI 상대 수
          <select value={bots} onChange={(e) => setBots(Number(e.target.value))}>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}명 (총 {n + 1}인)</option>)}
          </select>
        </label>
        <label className="row" style={{ alignItems: 'center', fontWeight: 700 }}>
          <span>익명 모드 <span className="note">게임 중 가명 · 끝나면 공개</span></span>
          <input type="checkbox" checked={anon} onChange={(e) => setAnon(e.target.checked)} style={{ width: 24, height: 24 }} />
        </label>
        <button type="button" className="btn ghost px" onClick={practice}>AI와 게임 시작</button>
      </section>
    </main>
  );
}
