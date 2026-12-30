# 실시간 멀티플레이 서버

구성: `server.ts` 하나로 Next.js 화면과 Socket.IO 서버를 함께 띄운다.
상시 켜 두는 서버(예: Oracle Cloud 무료 VM, Render)에 그대로 올릴 수 있다.

## 지금 되는 것 (로비 · 대기실)

- `src/server/rooms.ts` — 방 관리. 소켓과 분리해 테스트(`src/server/__tests__/rooms.test.ts`)
  - 6자리 방 코드(헷갈리는 0/O, 1/I/L 제외), 최대 6자리
  - 같은 플레이어 id 로 다시 들어오면 재접속으로 처리
  - 방장 이탈 · 끊김 시 방장 넘김, 대기실에서 30초 넘게 끊기면 자리 제거, 사람이 없으면 방 닫힘
  - 방장만 AI 추가 · 빼기, 익명 모드 설정
- `src/server/socket.ts` — 이벤트 연결. 메시지 형식은 `src/net/protocol.ts`
  - `room:create`, `room:join`, `room:leave`, `room:addAi`, `room:removeSeat`, `room:setAnonymous`
  - 서버 → 브라우저: `room:state` (방 전체 상태)
- 플레이어 id 는 브라우저 localStorage 에 저장(로그인 없음)

## 다음 단계 (게임 진행)

- 방장이 시작하면 서버가 `src/game` 엔진으로 덱 셔플 · 판정 · 점수 계산 (클라이언트 조작 방지)
- 각 브라우저에는 자기 손패만 보낸다
- 차례 제한 10초, 시간 초과 시 낼 수 있는 카드 중 하나를 자동으로 낸다
- 게임 중 접속이 끊기면 10초 뒤 AI가 자리를 이어받고, 돌아오면 다음 차례부터 넘겨준다
