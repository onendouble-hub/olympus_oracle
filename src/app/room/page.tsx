import { Suspense } from 'react';
import { RoomClient } from '@/components/RoomClient';

/** 대기실: /room?code=ABC234 (정적 빌드라 방 코드는 주소 뒤 ?code= 로 받는다) */
export default function RoomPage() {
  return (
    <Suspense fallback={<main className="app"><p className="note" style={{ marginTop: 40 }}>방에 들어가는 중…</p></main>}>
      <RoomClient />
    </Suspense>
  );
}
