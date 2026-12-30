# 실시간 멀티플레이 서버 (Cloudflare)

구성: Cloudflare Worker 하나 (`worker/index.ts`)
- `/parties/room/<방 코드>` → **Room** Durable Object. 방 하나 = 객체 하나, 이름이 곧 방 코드
- `/parties/lobby/main` → **Lobby** Durable Object. 열린 방 목록과 새 방 코드 발급
- 그 밖의 주소 → Next.js 정적 빌드(`out/`)

연결은 [PartyServer](https://github.com/cloudflare/partykit)(서버)와 PartySocket(브라우저, 자동 재연결)을 쓴다.
메시지 형식은 `src/net/protocol.ts`.

## 흐름

1. 로비에서 방 만들기 → Lobby 가 코드를 정하고 Room 에 `init()`(RPC) → 코드를 돌려줌
2. 브라우저가 `/room?code=…` 로 가서 Room 에 접속 (`playerId`, `name` 을 주소에 실어 보냄)
3. Room 이 상태가 바뀔 때마다 저장(Durable Object 저장소) → 모두에게 `state` → Lobby 에 `update()`
4. 연결이 끊기면 30초 뒤(알람) 자리에서 빼고, 사람이 없으면 방을 닫고 Lobby 에서 지운다

방 상태 로직은 `src/server/rooms.ts` 에 Durable Object 와 분리해 두어 vitest 로 테스트한다.
Durable Object 는 쉬는 동안 잠들고(hibernate), 깨어나면 저장소에서 상태를 다시 읽는다.

## 게임 진행

- 방장이 `start` 를 보내면 Room 이 `src/game/match.ts`(진행기)로 게임을 만든다
- 브라우저는 `bid` · `play` 만 보내고, 서버가 규칙을 검사한다 (클라이언트 조작 방지)
- 사람마다 자기 손패만 들어 있는 화면 데이터(`viewFor`)를 따로 보낸다. 셔플 시드와 공개 전 선언은 숨긴다
- 시간 진행은 Durable Object 알람: 선언 · 카드 마감(10초 + 여유 0.7초), AI 차례, 결과 화면(3초), AI 대신 시작(끊긴 뒤 10초)
- 화면에는 비밀 플레이어 id 대신 공개 자리 id 를 보낸다
- 게임 중 모두 1분 넘게 끊기면 방을 닫는다
