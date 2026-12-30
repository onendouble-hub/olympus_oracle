# 올림포스 오라클 (Olympus Oracle)

매 라운드 몇 번 이길지 먼저 선언하고, 정확히 그만큼만 이기는 2~6인 도트 카드 게임이에요.
스컬킹을 바탕으로 무늬·특수 카드·보너스를 새로 짰어요.

## 실행

Node.js 20 이상이 필요해요.

```bash
npm install
npm run dev        # 화면 http://localhost:3000 + 실시간 서버 http://localhost:8787
npm test           # 룰 엔진 · 방 관리 테스트
npm run typecheck  # 화면과 Worker 타입 검사
npm run preview    # 배포와 같은 구성으로 한 주소(8787)에서 확인
```

`npm run dev` 는 Next.js 개발 서버(화면)와 `wrangler dev`(Cloudflare Worker · Durable Objects)를 함께 띄워요.
같은 와이파이의 휴대폰에서는 `http://<내 PC IP>:3000` 으로 들어오면 돼요.

## Cloudflare 배포

화면은 정적 파일(`out/`)로 빌드하고, Worker 하나가 그 파일과 실시간 방 서버를 함께 맡아요.

1. Cloudflare 계정을 만들어요 (무료 플랜).
2. 처음 한 번 로그인: `npx wrangler login`
3. 배포: `npm run deploy` → `https://olympus-oracle.<계정>.workers.dev` 주소가 나와요.

설정은 `wrangler.jsonc` 에 있어요. 바인딩을 바꾸면 `npm run cf-typegen` 으로 Worker 타입을 다시 만들어 주세요.

## 지금 되는 것

- 첫 화면 `/`: 타이틀과 닉네임 입력 → 로비로
- 로비 `/lobby`: 방 만들기, 6자리 방 코드로 입장, 열린 방 목록(실시간), 혼자 연습(AI 1~5명)
- 대기실 `/room?code=코드`: 초대 링크 복사, 자리 6칸, 방장 표시, 방장의 AI 추가 · 빼기와 익명 모드 설정
  - 방장이 나가거나 끊기면 다음 사람에게 방장이 넘어가요
  - 대기실에서 30초 넘게 끊긴 사람은 자리에서 빠지고, 사람이 없으면 방이 닫혀요
- 멀티 게임: 방장이 시작하면 방 서버(Durable Object)가 진행해요
  - 각자 자기 손패만 받고, 다른 사람 선언은 모두 선언할 때까지 숨겨져요
  - 승리 선언 · 카드 내기 10초, 시간이 지나면 서버가 대신 내요 (고른 것이 있으면 그것을 내요)
  - AI 자리는 서버가 성격대로 두고, 게임 중 접속이 끊긴 사람은 10초 뒤 AI가 대신해요 (돌아오면 다시 직접)
  - 끝나면 결과를 보고 대기실로 돌아가 같은 방에서 다시 시작할 수 있어요
- 혼자 연습 AI 대전
- 10라운드 전체 진행: 승리 선언(10초) → 카드 내기(10초) → 판정 · 보너스 → 라운드 점수 → 최종 순위
- 2.5D 도트 게임 테이블과 특수 카드 연출 (제우스 번개, 헤라클레스 충격파, 메두사 석화, 날개 꺾인 전령)
- AI 4인물(아테나 · 아레스 · 디오니소스 · 아폴론)의 규칙 기반 플레이
- 익명 모드: 게임 중 가명, 끝나면 실명과 AI 여부 공개

## 폴더 구조

```
src/
  game/          룰 엔진 (화면과 분리된 순수 TypeScript)
    types.ts       카드 · 플레이어 · 게임 상태 타입
    deck.ts        인원별 덱 구성, 시드 셔플
    rules.ts       따라 내기 규칙, 승자 판정, 보너스, 기본 점수
    engine.ts      게임 진행 (라운드 · 선언 · 카드 내기 · 정산)
    ai.ts          AI 승리 선언 · 카드 선택
    __tests__/     룰 문서 예시를 그대로 옮긴 테스트
  pixel/         도트 그림 데이터 (캐릭터 스프라이트, 숫자 글꼴, 색)
  components/    PixelCard, GameTable(2.5D 테이블과 연출), PlayClient(게임 화면)
  net/           브라우저 ↔ 서버 메시지 형식(protocol.ts), 브라우저 소켓(client.ts)
  server/        방 하나의 대기실 상태(RoomState)와 로비 방 목록(LobbyRegistry)
  app/           Next.js 화면 (/ 첫 화면, /lobby 로비, /room?code= 대기실, /play 게임)
worker/          Cloudflare Worker: 방(Room) · 로비(Lobby) Durable Object
wrangler.jsonc   Worker 설정 (화면 파일 위치, Durable Object 바인딩)
docs/            룰 확정본 요약과 디자인 자료 링크
server/          실시간 서버 설계 메모
```

룰 엔진은 화면에 의존하지 않아서, 다음 단계의 실시간 서버에서 그대로 가져다 판정에 쓸 수 있어요.

## 다음 단계

2. 이탈 시 10초 뒤 AI 대체
3. 한글 도트 글꼴(예: 갈무리) 적용
4. 8비트 효과음과 연출 다듬기
