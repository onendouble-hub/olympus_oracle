import { describe, expect, it } from 'vitest';
import { MAX_SEATS, isValidCode, normalizeCode } from '@/net/protocol';
import { LobbyRegistry, RoomState, TAKEOVER_MS } from '../rooms';

function setup(name = '하늘') {
  let t = 1_000;
  const clock = { now: () => t, advance: (ms: number) => { t += ms; } };
  const r = RoomState.create('ABC234', 'p1', name, clock.now);
  if ('error' in r) throw new Error(r.error);
  r.join('p1', name); // 방장이 실제로 접속
  return { room: r, clock };
}

describe('방 코드', () => {
  it('6자리 코드를 겹치지 않게 만든다', () => {
    const reg = new LobbyRegistry();
    const a = reg.newCode();
    expect(isValidCode(a)).toBe(true);
    reg.upsert({ code: a, host: 'x', players: 1, humans: 1, max: 6, anonymous: false, status: 'waiting', createdAt: 0 });
    let n = 0;
    const fixed = new LobbyRegistry(reg.rooms, () => [0, 0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5][n++ % 12]);
    fixed.upsert({ ...reg.rooms[a], code: 'AAAAAA' });
    expect(fixed.newCode()).not.toBe('AAAAAA');
    expect(normalizeCode(' ab-c 23x9 ')).toBe('ABC23X');
  });
});

describe('방 만들기 · 입장 · 나가기', () => {
  it('닉네임이 없으면 만들 수 없다', () => {
    expect(RoomState.create('ABC234', 'p1', '   ')).toHaveProperty('error');
  });

  it('방장은 접속하기 전까지 끊긴 상태로 시작한다', () => {
    const r = RoomState.create('ABC234', 'p1', '하늘');
    if ('error' in r) throw new Error();
    expect(r.seats[0].connected).toBe(false);
    r.join('p1', '하늘');
    expect(r.seats[0].connected).toBe(true);
  });

  it('같은 이름은 숫자를 붙여 구분한다', () => {
    const { room } = setup();
    room.join('p2', '하늘');
    expect(room.seats.map((s) => s.name)).toEqual(['하늘', '하늘2']);
  });

  it('6명이 차면 더 들어올 수 없다', () => {
    const { room } = setup();
    for (let i = 2; i <= MAX_SEATS; i++) expect(room.join(`p${i}`, `사람${i}`).ok).toBe(true);
    expect(room.join('p7', '늦은사람').ok).toBe(false);
  });

  it('이미 앉아 있으면 다시 접속으로 처리한다', () => {
    const { room } = setup();
    room.disconnect('p1');
    expect(room.seats[0].connected).toBe(false);
    expect(room.join('p1', '하늘').ok).toBe(true);
    expect(room.seats).toHaveLength(1);
    expect(room.seats[0].connected).toBe(true);
  });

  it('방장이 나가면 다음 사람이 방장이 되고, 사람이 없으면 빈 방이 된다', () => {
    const { room } = setup();
    room.join('p2', '도윤');
    room.addAi('p1');
    room.leave('p1');
    expect(room.data.hostId).toBe('p2');
    room.leave('p2');
    expect(room.hasHumans).toBe(false);
  });
});

describe('접속 끊김', () => {
  it('끊긴 방장은 접속 중인 사람에게 방장을 넘긴다', () => {
    const { room } = setup();
    room.join('p2', '도윤');
    room.disconnect('p1');
    expect(room.data.hostId).toBe('p2');
  });

  it('대기실에서 오래 끊긴 사람은 자리에서 빠진다', () => {
    const { room, clock } = setup();
    room.join('p2', '도윤');
    room.disconnect('p2');
    expect(room.nextSweepAt(30_000)).toBe(1_000 + 30_000);
    clock.advance(10_000);
    expect(room.sweep(30_000)).toBe(false);
    clock.advance(25_000);
    expect(room.sweep(30_000)).toBe(true);
    expect(room.seats.map((s) => s.id)).toEqual(['p1']);
    expect(room.nextSweepAt(30_000)).toBeNull();
  });

  it('모두 오래 끊기면 사람이 없는 방이 된다', () => {
    const { room, clock } = setup();
    room.addAi('p1');
    room.disconnect('p1');
    clock.advance(31_000);
    room.sweep(30_000);
    expect(room.hasHumans).toBe(false);
  });
});

describe('방장 설정', () => {
  it('AI를 이름이 겹치지 않게 추가하고 뺄 수 있다', () => {
    const { room } = setup();
    room.addAi('p1');
    room.addAi('p1');
    const ai = room.seats.filter((s) => s.kind === 'ai');
    expect(ai.map((s) => s.name)).toEqual(['아테나', '아레스']);
    expect(room.removeSeat('p1', ai[0].pub).ok).toBe(true);
    expect(room.seats.filter((s) => s.kind === 'ai').map((s) => s.name)).toEqual(['아레스']);
  });

  it('AI로 6자리를 채우면 더 추가할 수 없다', () => {
    const { room } = setup();
    for (let i = 0; i < MAX_SEATS - 1; i++) expect(room.addAi('p1').ok).toBe(true);
    expect(room.addAi('p1').ok).toBe(false);
  });

  it('방장이 아니면 설정을 바꿀 수 없고, 사람 자리는 뺄 수 없다', () => {
    const { room } = setup();
    room.join('p2', '도윤');
    expect(room.addAi('p2')).toEqual({ ok: false, error: '방장만 할 수 있어요.' });
    expect(room.setAnonymous('p2', true).ok).toBe(false);
    expect(room.removeSeat('p1', room.pubOf('p2')!).ok).toBe(false);
    expect(room.view().seats.some((s) => s.id === 'p2')).toBe(false); // 비밀 id 는 화면에 보내지 않는다
    expect(room.setAnonymous('p1', true).ok).toBe(true);
    expect(room.view().anonymous).toBe(true);
  });

  it('저장했다가 다시 꺼내도 그대로다', () => {
    const { room } = setup();
    room.addAi('p1');
    const copy = new RoomState(JSON.parse(JSON.stringify(room.data)));
    expect(copy.view()).toEqual(room.view());
    copy.addAi('p1');
    expect(copy.seats.map((s) => s.name)).toEqual(['하늘', '아테나', '아레스']);
  });
});

describe('로비 방 목록', () => {
  it('대기 중인 방을 최근 순으로 보여 주고, 지운 방은 빠진다', () => {
    const reg = new LobbyRegistry();
    const a = setup('하늘').room, b = setup('도윤').room;
    b.data.code = 'XYZ789';
    b.data.createdAt = 5_000;
    a.addAi('p1');
    reg.upsert(a.summary());
    reg.upsert(b.summary());
    expect(reg.list().map((r) => r.code)).toEqual(['XYZ789', 'ABC234']);
    expect(reg.list()[1]).toEqual({ code: 'ABC234', host: '하늘', players: 2, humans: 1, max: MAX_SEATS, anonymous: false, status: 'waiting' });
    reg.remove('XYZ789');
    expect(reg.list().map((r) => r.code)).toEqual(['ABC234']);
  });
});

describe('게임 시작과 진행', () => {
  it('방장만, 2명 이상일 때 시작할 수 있다', () => {
    const { room } = setup();
    expect(room.start('p1').ok).toBe(false);
    room.join('p2', '도윤');
    expect(room.start('p2').ok).toBe(false);
    expect(room.start('p1').ok).toBe(true);
    expect(room.data.status).toBe('playing');
    expect(room.join('p3', '늦은사람').ok).toBe(false);
  });

  it('끊긴 사람은 10초 뒤 AI 가 대신하고, 시간만으로 게임이 끝나면 대기실로 돌아간다', () => {
    const { room, clock } = setup();
    room.addAi('p1');
    room.join('p2', '도윤');
    room.start('p1');
    room.disconnect('p2');
    const p2 = room.pubOf('p2')!;
    expect(room.autoSet().has(p2)).toBe(false);
    clock.advance(TAKEOVER_MS);
    expect(room.autoSet().has(p2)).toBe(true);
    room.join('p2', '도윤');
    expect(room.autoSet().has(p2)).toBe(false);
    for (let i = 0; i < 3000 && room.data.status === 'playing'; i++) {
      const w = room.wakeAt(30_000);
      if (w === null) break;
      clock.advance(Math.max(0, w - clock.now()));
      room.tick();
    }
    expect(room.data.status).toBe('waiting');
    expect(room.data.match?.game.phase).toBe('gameOver');
    expect(room.matchViewFor('p1')?.me).toBe(room.pubOf('p1'));
  });

  it('게임 중 나가면 그 자리는 AI 로 바뀌어 끝까지 진행되고, 다시 들어올 수 없다', () => {
    const { room } = setup();
    room.join('p2', '도윤');
    room.start('p1');
    const pub = room.pubOf('p2')!;
    room.leave('p2');
    expect(room.seats).toHaveLength(2);
    const seat = room.seats.find((s) => s.pub === pub)!;
    expect(seat.kind).toBe('ai');
    expect(room.autoSet().has(pub)).toBe(true);
    expect(room.data.match!.game.players.find((p) => p.id === pub)!.isAI).toBe(true);
    expect(room.join('p2', '도윤').ok).toBe(false);
    expect(room.hasHumans).toBe(true);
  });

  it('게임 중 마지막 사람이 나가면 사람이 없는 방이 된다 (방 닫힘)', () => {
    const { room } = setup();
    room.addAi('p1');
    room.join('p2', '도윤');
    room.start('p1');
    room.leave('p1');
    expect(room.data.hostId).toBe('p2');
    room.leave('p2');
    expect(room.hasHumans).toBe(false);
  });
});
