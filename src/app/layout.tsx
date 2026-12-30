import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '올림포스 오라클',
  description: '승리 수를 예언하는 2~6인 도트 카드 게임',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#191A3A' };

/**
 * 글꼴은 브라우저가 Google Fonts에서 불러온다 (빌드 때 네트워크가 필요 없다).
 * 한글 도트 글꼴로 바꿀 때는 글꼴 파일을 public/fonts에 넣고 globals.css의 @font-face로 연결한다.
 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Press+Start+2P&family=Noto+Sans+KR:wght@500;700;900&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
}
