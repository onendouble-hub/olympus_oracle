'use client';

import { type ReactNode, useEffect, useRef } from 'react';
import { ranking } from '@/game';
import type { GameState, PlayerId } from '@/game';
import { EMBLEM_H, EMBLEM_SLOT, EMBLEM_W, emblemCanvas } from '@/pixel/emblem';
import { sfx } from '@/audio/sfx';

interface Props {
  game: GameState;
  me: PlayerId;
  colorOf: (id: PlayerId) => string;
  actions: ReactNode;
}

const EMBLEM_SCALE = 4;
const CONFETTI = ['#FFD447', '#FFF6DA', '#8CF0A8', '#FFA05A', '#7FC0F5', '#FF8A7A'];

/** 금빛 날개 장식을 크게 그리고, 가운데 판에 우승자 머리글자를 얹는다 */
function ChampionEmblem({ letter, color }: { letter: string; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const x = cv?.getContext('2d');
    if (!cv || !x) return;
    x.imageSmoothingEnabled = false;
    x.clearRect(0, 0, cv.width, cv.height);
    x.drawImage(emblemCanvas(true), 0, 0, EMBLEM_W * EMBLEM_SCALE, EMBLEM_H * EMBLEM_SCALE);
  }, []);
  const s = EMBLEM_SLOT;
  return (
    <div className="champ-emblem" style={{ width: EMBLEM_W * EMBLEM_SCALE, height: EMBLEM_H * EMBLEM_SCALE }}>
      <canvas ref={ref} width={EMBLEM_W * EMBLEM_SCALE} height={EMBLEM_H * EMBLEM_SCALE} aria-hidden="true" />
      <span className="champ-letter mono" style={{
        left: s.x * EMBLEM_SCALE, top: s.y * EMBLEM_SCALE, width: s.w * EMBLEM_SCALE, height: s.h * EMBLEM_SCALE, background: color,
      }}>{letter}</span>
    </div>
  );
}

/** 10라운드가 끝난 뒤의 최종 결과: 우승자 · 시상대 · 전체 순위 */
export function FinalResult({ game, me, colorOf, actions }: Props) {
  const ranks = ranking(game);
  const champs = ranks.filter((r) => r.rank === 1);
  const mine = ranks.find((r) => r.player.id === me);
  const label = (id: PlayerId) => {
    const p = game.players.find((x) => x.id === id)!;
    return game.anonymous && p.alias ? `${p.name}` : p.name;
  };
  const stats = (id: PlayerId) => {
    const rows = game.history.map((round) => round.find((r) => r.player === id)!);
    return { hits: rows.filter((r) => r.bid === r.won).length, bonus: rows.reduce((s, r) => s + r.bonus, 0) };
  };
  const iWon = champs.some((c) => c.player.id === me);
  // 마무리 음악: 내가 우승하면 승리 팡파르, 아니면 마무리 멜로디
  useEffect(() => { if (iWon) sfx.victory(); else sfx.gameEnd(); }, [iWon]);
  // 시상대: 2위 · 1위 · 3위 순서로 놓는다
  const podium = [ranks[1], ranks[0], ranks[2]].filter(Boolean);
  const heightOf = (rank: number) => (rank === 1 ? 96 : rank === 2 ? 68 : 48);

  return (
    <section className="final px" aria-label="최종 결과">
      <div className="confetti" aria-hidden="true">
        {Array.from({ length: 28 }, (_, i) => (
          <i key={i} style={{ left: `${(i * 37) % 100}%`, background: CONFETTI[i % CONFETTI.length], animationDelay: `${(i % 7) * 0.35}s`, animationDuration: `${2.6 + (i % 5) * 0.4}s` }} />
        ))}
      </div>

      <p className="final-kicker mono">THE ORACLE HAS SPOKEN</p>
      <h2 className="final-title">신탁이 내려졌다</h2>

      <ChampionEmblem letter={label(champs[0].player.id)[0]} color={colorOf(champs[0].player.id)} />
      <div className="champ-name" role="status">
        <span className="ribbon mono">{champs.length > 1 ? 'CO-CHAMPIONS' : 'CHAMPION'}</span>
        <b>{champs.map((c) => label(c.player.id)).join(' · ')}</b>
        <span className="mono champ-score">{champs[0].score}<small>점</small></span>
      </div>
      <p className="final-line">
        {iWon ? '올림포스의 왕좌는 당신의 것이에요!' : mine ? `나는 ${mine.rank}위 · ${mine.score}점` : `${game.maxRounds}라운드가 모두 끝났어요`}
      </p>

      <div className="podium" aria-hidden="true">
        {podium.map((r) => (
          <div key={r.player.id} className={`stand rank${r.rank}${r.player.id === me ? ' me' : ''}`}>
            <span className="stand-av mono" style={{ background: colorOf(r.player.id) }}>{label(r.player.id)[0]}</span>
            <span className="stand-name">{label(r.player.id)}</span>
            <div className="stand-block" style={{ height: heightOf(r.rank) }}>
              <b className="mono">{r.rank}</b>
              <small className="mono">{r.score}</small>
            </div>
          </div>
        ))}
      </div>

      <ol className="final-list">
        {ranks.map((r) => {
          const p = r.player, st = stats(p.id);
          return (
            <li key={p.id} className={`final-row${p.id === me ? ' me' : ''}${r.rank === 1 ? ' gold' : ''}`}>
              <span className="mono final-rank">{r.rank}</span>
              <span className="final-who">
                <b>{label(p.id)}{p.id === me ? ' (나)' : ''}</b>
                <small>
                  {game.anonymous && p.alias ? `가명 ${p.alias} · ` : ''}{p.isAI ? 'AI · ' : ''}선언 적중 {st.hits}/{game.maxRounds} · 보너스 {st.bonus > 0 ? '+' : ''}{st.bonus}
                </small>
              </span>
              <span className="mono final-score">{r.score}</span>
            </li>
          );
        })}
      </ol>
      <div className="final-actions">{actions}</div>
    </section>
  );
}
