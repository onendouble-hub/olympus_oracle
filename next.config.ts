import type { NextConfig } from 'next';

/**
 * 화면은 정적 파일(out/)로 빌드해서 Cloudflare Worker 가 그대로 내려 준다.
 * 실시간 방 서버는 worker/ 의 Durable Objects 가 맡는다.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: 'export',
  // 개발 중(npm run dev) 같은 와이파이의 휴대폰에서 http://<PC IP>:3000 으로 들어올 수 있게 한다.
  // 막혀 있으면 화면 스크립트가 내려가지 않아 버튼이 눌리지 않고 회색으로만 보인다.
  allowedDevOrigins: ['192.168.*.*', '10.*.*.*', '172.*.*.*'],
};

export default nextConfig;
