'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { PixelCard } from '@/components/PixelCard';
import { getSavedName, saveName } from '@/net/client';
import { NAME_MAX, cleanName } from '@/net/protocol';

const HEROES = [
  { id: 'z', kind: 'zeus' },
  { id: 'h', kind: 'heracles' },
  { id: 'e', kind: 'hermes' },
  { id: 'm', kind: 'medusa' },
] as const;

/** 첫 화면: 타이틀과 닉네임. 입장하면 로비로 간다. */
export default function Title() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setName(getSavedName());
    setReady(true);
  }, []);

  const nick = cleanName(name);
  const enter = () => {
    if (!nick) return;
    saveName(nick);
    router.push('/lobby');
  };

  return (
    <main className="app title-screen">
      <div className="title-sky" aria-hidden="true" />
      <h1 className="title-logo">
        <span className="mono">OLYMPUS</span>
        <span className="mono sub">ORACLE</span>
      </h1>
      <p className="title-tag">신탁으로 승리 수를 예언하라</p>

      <div className="title-cards" aria-hidden="true">
        {HEROES.map((c, i) => (
          <div key={c.id} className="title-card" style={{ left: i * 70, animationDelay: `${i * 0.25}s`, zIndex: i }}>
            <PixelCard card={c} scale={4} />
          </div>
        ))}
      </div>

      <form className="panel px title-form" onSubmit={(e) => { e.preventDefault(); enter(); }}>
        <label className="field">닉네임
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX}
            placeholder={`최대 ${NAME_MAX}자`} autoComplete="nickname" autoFocus={ready && !name} />
        </label>
        <button type="submit" className="btn px" disabled={!nick}>입장하기</button>
      </form>
      <p className="note">2~6인 · 10라운드 · 친구와 함께 또는 AI와 연습</p>
    </main>
  );
}
