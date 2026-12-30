'use client';

/**
 * 8비트 효과음. 소리 파일 없이 브라우저의 Web Audio 로 그 자리에서 만든다 (저작권 걱정 없음, 용량 0).
 * 브라우저는 사용자가 한 번 누르기 전까지 소리를 막으므로, 첫 터치/클릭 때 오디오를 깨운다.
 */

type Wave = OscillatorType;
const MUTE_KEY = 'olympus.muted';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
const listeners = new Set<(m: boolean) => void>();

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

if (typeof window !== 'undefined') {
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* 무시 */ }
  const unlock = () => { audio(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}

export function isMuted() { return muted; }
export function setMuted(m: boolean) {
  muted = m;
  try { localStorage.setItem(MUTE_KEY, m ? '1' : '0'); } catch { /* 무시 */ }
  listeners.forEach((l) => l(m));
}
export function onMuteChange(l: (m: boolean) => void) { listeners.add(l); return () => { listeners.delete(l); }; }

/** 음 하나. slide 가 있으면 그 주파수로 미끄러진다 */
function tone(freq: number, dur: number, { type = 'square' as Wave, vol = 0.5, at = 0, slide = 0, attack = 0.005 } = {}) {
  const a = audio();
  if (!a || !master || muted) return;
  const t = a.currentTime + at;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** 잡음 (번개 · 바람 · 돌 부서짐). from→to 로 필터가 움직인다 */
function noise(dur: number, { vol = 0.5, at = 0, from = 4000, to = 400, q = 0.8, kind = 'lowpass' as BiquadFilterType } = {}) {
  const a = audio();
  if (!a || !master || muted) return;
  const t = a.currentTime + at;
  const len = Math.max(1, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = kind; f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

const notes = (seq: [number, number][], step: number, opt: Parameters<typeof tone>[2] = {}) =>
  seq.forEach(([f, len], i) => tone(f, len, { ...opt, at: (opt.at ?? 0) + i * step }));

/** 게임에서 쓰는 효과음 모음 */
export const sfx = {
  click: () => tone(880, 0.05, { vol: 0.25 }),
  select: () => tone(660, 0.06, { vol: 0.3, slide: 990 }),
  cardPlace: () => { noise(0.06, { vol: 0.35, from: 3000, to: 800 }); tone(220, 0.08, { type: 'triangle', vol: 0.4 }); },
  bid: () => notes([[523, 0.08], [784, 0.12]], 0.07, { vol: 0.35 }),
  myTurn: () => notes([[659, 0.1], [988, 0.16]], 0.09, { vol: 0.35, type: 'triangle' }),
  tick: () => tone(1320, 0.04, { vol: 0.25 }),
  hurryTick: () => tone(1760, 0.05, { vol: 0.35, type: 'square' }),
  lead: () => tone(1175, 0.12, { vol: 0.3, type: 'triangle', slide: 1568 }),
  roundStart: () => notes([[392, 0.1], [523, 0.1], [659, 0.1], [784, 0.25]], 0.09, { vol: 0.35 }),
  bonus: (i = 0) => notes([[784 + i * 60, 0.06], [1175 + i * 90, 0.12]], 0.05, { vol: 0.3, at: 0 }),
  minus: () => notes([[330, 0.12], [247, 0.22]], 0.12, { vol: 0.35, type: 'sawtooth' }),
  /** 제우스: 우르릉 + 쾅 */
  thunder: (power = 1) => {
    noise(0.9 * power, { vol: 0.7 * power, from: 6000, to: 120 });
    tone(70, 0.7 * power, { type: 'sawtooth', vol: 0.45 * power, slide: 35 });
    noise(0.08, { vol: 0.6, from: 9000, to: 3000, kind: 'highpass' });
  },
  zap: () => { tone(1800, 0.12, { type: 'square', vol: 0.2, slide: 300 }); noise(0.1, { vol: 0.2, from: 8000, to: 2000, kind: 'highpass' }); },
  /** 헤라클레스: 들어 올리는 소리 → 쿵 */
  windup: () => tone(180, 0.28, { type: 'triangle', vol: 0.3, slide: 420 }),
  smash: () => {
    tone(90, 0.45, { type: 'sine', vol: 0.9, slide: 40, attack: 0.002 });
    noise(0.35, { vol: 0.7, from: 2500, to: 100 });
    tone(55, 0.6, { type: 'square', vol: 0.25, slide: 30 });
  },
  /** 메두사: 쉬익 + 내려가는 음 */
  hiss: () => { noise(0.6, { vol: 0.3, from: 7000, to: 3000, kind: 'highpass', q: 2 }); tone(880, 0.6, { type: 'triangle', vol: 0.2, slide: 220 }); },
  petrify: () => { noise(0.25, { vol: 0.45, from: 1500, to: 200 }); tone(160, 0.2, { type: 'square', vol: 0.25, slide: 80 }); },
  mirror: () => notes([[1568, 0.1], [2093, 0.1], [2637, 0.1], [3136, 0.2]], 0.06, { vol: 0.2, type: 'triangle' }),
  /** 헤르메스: 휘익 */
  whoosh: () => noise(0.45, { vol: 0.45, from: 400, to: 5000, kind: 'bandpass', q: 1.5 }),
  fall: () => { tone(880, 0.6, { type: 'square', vol: 0.25, slide: 110 }); noise(0.2, { vol: 0.25, at: 0.55, from: 1200, to: 200 }); },
  /** 일반 승리: 반짝 */
  shine: () => notes([[1047, 0.08], [1319, 0.08], [1568, 0.08], [2093, 0.2]], 0.06, { vol: 0.25, type: 'triangle' }),
  victory: () => {
    notes([[523, 0.12], [523, 0.12], [523, 0.12], [698, 0.5]], 0.14, { vol: 0.35 });
    notes([[622, 0.25], [698, 0.25], [784, 0.7]], 0.2, { vol: 0.35, at: 0.7 });
    notes([[262, 0.4], [349, 0.4], [392, 0.8]], 0.2, { vol: 0.25, type: 'triangle', at: 0.7 });
  },
  gameEnd: () => notes([[392, 0.15], [523, 0.15], [659, 0.15], [523, 0.15], [784, 0.6]], 0.14, { vol: 0.3, type: 'triangle' }),
};
