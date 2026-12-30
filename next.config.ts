import type { NextConfig } from 'next';

/**
 * 화면은 정적 파일(out/)로 빌드해서 Cloudflare Worker 가 그대로 내려 준다.
 * 실시간 방 서버는 worker/ 의 Durable Objects 가 맡는다.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: 'export',
};

export default nextConfig;
