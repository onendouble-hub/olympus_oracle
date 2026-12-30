import { createServer } from 'node:http';
import net from 'node:net';
import next from 'next';
import { Server } from 'socket.io';
import type { ClientToServer, ServerToClient } from './src/net/protocol';
import { attachRooms, type SocketData } from './src/server/socket';

/**
 * Next.js 화면과 Socket.IO 실시간 서버를 한 프로세스로 띄운다.
 *   개발: npm run dev        (tsx server.ts)
 *   운영: npm run build → npm start  (tsx server.ts --prod)
 * 포트: PORT 환경 변수(기본 3000). 이미 쓰는 중이면 3001, 3002… 로 넘어간다.
 */
const dev = !process.argv.includes('--prod');
const wantedPort = Number(process.env.PORT ?? 3000);
const hostname = process.env.HOST ?? '0.0.0.0';

/** 그 포트에 이미 누가 응답하는지 확인한다 (IPv4 · IPv6 localhost 둘 다). */
function answers(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = net.connect({ port, host });
    const done = (v: boolean) => { sock.destroy(); resolve(v); };
    sock.setTimeout(400);
    sock.once('connect', () => done(true));
    sock.once('timeout', () => done(false));
    sock.once('error', () => done(false));
  });
}

/** 직접 열어 봐서 비어 있는지 확인한다. */
function canListen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, hostname, () => probe.close(() => resolve(true)));
  });
}

async function findPort(start: number): Promise<number> {
  for (let port = start; port < start + 20; port++) {
    const busy = (await answers(port, '127.0.0.1')) || (await answers(port, '::1'));
    if (!busy && (await canListen(port))) return port;
    console.log(`> ${port}번 포트는 이미 사용 중이라 다음 포트를 찾아요.`);
  }
  throw new Error(`${start}~${start + 19}번 포트가 모두 사용 중이에요. PORT 환경 변수로 다른 포트를 지정해 주세요.`);
}

async function main() {
  const port = await findPort(wantedPort);
  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();
  await app.prepare();

  const httpServer = createServer((req, res) => { void handle(req, res); });
  // Next 개발 서버의 화면 새로고침(HMR) 연결을 끊지 않도록 destroyUpgrade 를 끈다.
  const io = new Server<ClientToServer, ServerToClient, Record<string, never>, SocketData>(httpServer, { destroyUpgrade: false });
  attachRooms(io);

  httpServer.listen(port, hostname, () => {
    console.log(`> 올림포스 오라클 서버: http://localhost:${port} (${dev ? '개발' : '운영'})`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
