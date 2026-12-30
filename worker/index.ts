import { routePartykitRequest } from 'partyserver';

export { Room } from './room';
export { Lobby } from './lobby';

/**
 * /parties/room/<방 코드>  → 방 Durable Object (대기실)
 * /parties/lobby/main      → 로비 Durable Object (방 목록 · 방 만들기)
 * 그 밖의 주소              → Next.js 정적 빌드(out/) 화면
 */
export default {
  async fetch(request, env) {
    return (await routePartykitRequest(request, env, { cors: true })) ?? env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
