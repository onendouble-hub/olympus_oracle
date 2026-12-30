export type Suit = 'spade' | 'heart' | 'diamond' | 'club';
export type SpecialKind = 'hermes' | 'heracles' | 'zeus' | 'medusa';

export interface NumberCard {
  id: string;
  kind: 'num';
  suit: Suit;
  rank: number; // 1~13
}

export interface SpecialCard {
  id: string;
  kind: SpecialKind;
}

export type Card = NumberCard | SpecialCard;

export type PlayerId = string;

/** AI 인물. 성격에 따라 승리 선언과 카드 선택이 달라진다. */
export type Persona = 'athena' | 'ares' | 'dionysus' | 'apollo';

export interface Player {
  id: PlayerId;
  name: string;
  isAI: boolean;
  persona?: Persona;
  /** 익명 모드에서 게임 중에 보여 줄 가명 */
  alias?: string;
}

export interface Play {
  player: PlayerId;
  card: Card;
}

/** 승자를 정한 판정 방식 */
export type JudgeMode = 'normal' | 'zeus' | 'heracles' | 'medusa' | 'hermes';

export interface Judgement {
  /** plays 배열 안에서 이긴 카드의 위치 */
  winnerIndex: number;
  mode: JudgeMode;
}

export type BonusName =
  | '왕의 공물'
  | '페르세우스의 일격'
  | '영웅의 결투'
  | '아버지의 심판'
  | '석화의 시선'
  | '신들의 석상'
  | '거울의 저주'
  | '날개 꺾인 전령';

export interface Bonus {
  player: PlayerId;
  name: BonusName;
  points: number;
}

export interface TurnResult {
  plays: Play[];
  judgement: Judgement;
  winner: PlayerId;
  bonuses: Bonus[];
}

export interface RoundScore {
  player: PlayerId;
  bid: number;
  won: number;
  base: number;
  bonus: number;
  total: number;
}

export type Phase = 'bidding' | 'playing' | 'turnEnd' | 'roundEnd' | 'gameOver';

export interface GameState {
  players: Player[];
  maxRounds: number;
  round: number;
  /** 이번 라운드를 시작하는 자리 (players 인덱스) */
  startSeat: number;
  phase: Phase;
  hands: Record<PlayerId, Card[]>;
  bids: Record<PlayerId, number | null>;
  won: Record<PlayerId, number>;
  /** 이번 라운드에 쌓인 보너스·페널티 합계 */
  roundBonus: Record<PlayerId, number>;
  scores: Record<PlayerId, number>;
  /** 이번 턴을 시작한 자리 */
  leader: number;
  /** 이번 라운드의 몇 번째 턴인지 (1부터) */
  turn: number;
  currentPlays: Play[];
  lastTurn: TurnResult | null;
  history: RoundScore[][];
  anonymous: boolean;
  seed: number;
}
