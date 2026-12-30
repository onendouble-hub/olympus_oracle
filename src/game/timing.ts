import type { TurnResult } from './types';

/**
 * 턴 판정 연출(번개, 내리찍기, 석화 등)이 끝나기까지 걸리는 시간(ms).
 * 서버는 이만큼 기다린 뒤 결과 판을 보여 주는 시간(3초)을 센다. 화면(GameTable)의 연출 시간표와 맞춰 둔다.
 */
export function effectMs(result: TurnResult | null): number {
  if (!result) return 0;
  const kinds = result.plays.map((p) => p.card.kind);
  const START = 200; // 연출은 결과가 나오고 0.2초 뒤에 시작한다
  switch (result.judgement.mode) {
    case 'zeus': return START + 1500;
    case 'heracles': return START + 1300;
    case 'hermes': return START + 1200;
    case 'medusa': {
      // 메두사 · 제우스 · 헤라클레스 · 숫자 카드가 0.18초 간격으로 차례로 굳고, 1등이 0.3초 떠오른다
      const targets = Math.max(0, kinds.filter((k) => k !== 'hermes').length - 2);
      return START + Math.max(2200, 750 + targets * 180 + 450 + 300);
    }
    default: return START + 700 + (kinds.includes('hermes') ? 500 : 0);
  }
}
