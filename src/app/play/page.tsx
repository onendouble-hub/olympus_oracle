import { Suspense } from 'react';
import { PlayClient } from '@/components/PlayClient';

export default function PlayPage() {
  return (
    <Suspense fallback={<main className="app"><p className="note">게임을 준비하고 있어요…</p></main>}>
      <PlayClient />
    </Suspense>
  );
}
