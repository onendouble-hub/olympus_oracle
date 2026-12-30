import { describe, expect, it } from 'vitest';
import { MAX_SEATS, isValidCode, normalizeCode } from '@/net/protocol';
import { RoomManager } from '../rooms';

function setup() {
  let t = 1_000;
  const clock = { advance: (ms: number) => { t += ms; } };
  const rm = new RoomManager(Math.random, () => t);
  return { rm, clock };
}

const created = (rm: RoomManager, id = 'p1', name = '하늘') => {
  const r = rm.create(id, name);
  if (!r.ok) throw new Error(r.error);
  return r.room;
};

describe('방 코드', () => {
  it('6자리 코드를 만들고 소문자 입력도 받아 준다', () => {
    const { rm } = setup();
    const room = created(rm);
    expect(isValidCode(room.code)).toBe(true);
    const r = rm.join(room.code.toLowerCase(), 'p2', '도윤');
    expect(r.ok).toBe(true);
    expect(normalizeCode(' ab-c 23x9 ')).toBe('ABC23X');
  });

  it('없는 코드와 잘못된 코드는 거절한다', () => {
    const { rm } = setup();
    expect(rm.join('ABCDEF', 'p2', '도윤')).toEqual({ ok: false, error: '그 코드의 방이 없어요.' });
    expect(rm.join('AB', 'p2', '도윤').ok).toBe(false);
  });
});

describe('입장과 나가기', () => {
  it('닉네임이 없으면 만들 수 없다', () => {
    const { rm } = setup();
    expect(rm.create('p1', '   ').ok).toBe(false);
  });

  it('같은 이름은 숫자를 붙여 구분한다', () => {
    const { rm } = setup();
    const room = created(rm);
    rm.join(room.code, 'p2', '하늘');
    expect(room.seats.map((s) => s.name)).toEqual(['하늘', '하늘2']);
  });

  it('6명이 차면 더 들어올 수 없다', () => {
    const { rm } = setup();
    const room = created(rm);
    for (let i = 2; i <= MAX_SEATS; i++) expect(rm.join(room.code, `p${i}`, `사람${i}`).ok).toBe(true);
    expect(rm.join(room.code, 'p7', '늦은사람')).toMatchObject({ ok: false });
  });

  it('이미 앉아 있으면 다시 접속으로 처리한다', () => {
    const { rm } = setup();
    const room = created(rm);
    rm.disconnect('p1');
    expect(room.seats[0].connected).toBe(false);
    expect(rm.join(room.code, 'p1', '하늘').ok).toBe(true);
    expect(room.seats).toHaveLength(1);
    expect(room.seats[0].connected).toBe(true);
  });

  it('방장이 나가면 다음 사람이 방장이 되고, 사람이 없으면 방이 닫힌다', () => {
    const { rm } = setup();
    const room = created(rm);
    rm.join(room.code, 'p2', '도윤');
    rm.addAi('p1');
    rm.leave('p1');
    expect(room.hostId).toBe('p2');
    expect(rm.leave('p2')).toBeNull();
    expect(rm.rooms.has(room.code)).toBe(false);
  });

  it('다른 방에 들어가면 이전 방에서 빠진다', () => {
    const { rm } = setup();
    const a = created(rm, 'p1');
    const b = created(rm, 'p2', '도윤');
    rm.join(a.code, 'p3', '서연');
    rm.join(b.code, 'p3', '서연');
    expect(a.seats.map((s) => s.id)).toEqual(['p1']);
    expect(b.seats.map((s) => s.id)).toEqual(['p2', 'p3']);
  });
});

describe('접속 끊김', () => {
  it('끊긴 방장은 접속 중인 사람에게 방장을 넘긴다', () => {
    const { rm } = setup();
    const room = created(rm);
    rm.join(room.code, 'p2', '도윤');
    rm.disconnect('p1');
    expect(room.hostId).toBe('p2');
  });

  it('대기실에서 오래 끊긴 사람은 자리에서 빠진다', () => {
    const { rm, clock } = setup();
    const room = created(rm);
    rm.join(room.code, 'p2', '도윤');
    rm.disconnect('p2');
    clock.advance(10_000);
    expect(rm.sweep(30_000).changed).toHaveLength(0);
    clock.advance(25_000);
    const res = rm.sweep(30_000);
    expect(res.changed).toEqual([room]);
    expect(room.seats.map((s) => s.id)).toEqual(['p1']);
  });

  it('모두 오래 끊기면 방이 닫힌다', () => {
    const { rm, clock } = setup();
    const room = created(rm);
    rm.addAi('p1');
    rm.disconnect('p1');
    clock.advance(31_000);
    expect(rm.sweep(30_000).closed).toEqual([room.code]);
    expect(rm.rooms.size).toBe(0);
  });
});

describe('방장 설정', () => {
  it('AI를 이름이 겹치지 않게 추가하고 뺄 수 있다', () => {
    const { rm } = setup();
    const room = created(rm);
    rm.addAi('p1');
    rm.addAi('p1');
    const ai = room.seats.filter((s) => s.kind === 'ai');
    expect(ai.map((s) => s.name)).toEqual(['아테나', '아레스']);
    expect(rm.removeSeat('p1', ai[0].id).ok).toBe(true);
    expect(room.seats.filter((s) => s.kind === 'ai').map((s) => s.name)).toEqual(['아레스']);
  });

  it('AI로 6자리를 채우면 더 추가할 수 없다', () => {
    const { rm } = setup();
    created(rm);
    for (let i = 0; i < MAX_SEATS - 1; i++) expect(rm.addAi('p1').ok).toBe(true);
    expect(rm.addAi('p1').ok).toBe(false);
  });

  it('방장이 아니면 설정을 바꿀 수 없고, 사람 자리는 뺄 수 없다', () => {
    const { rm } = setup();
    const room = created(rm);
    rm.join(room.code, 'p2', '도윤');
    expect(rm.addAi('p2')).toEqual({ ok: false, error: '방장만 할 수 있어요.' });
    expect(rm.setAnonymous('p2', true).ok).toBe(false);
    expect(rm.removeSeat('p1', 'p2').ok).toBe(false);
    expect(rm.setAnonymous('p1', true).ok).toBe(true);
    expect(rm.view(room).anonymous).toBe(true);
  });
});

describe('로비 방 목록', () => {
  it('방장 이름과 인원을 보여 주고, 닫힌 방은 빠진다', () => {
    const { rm } = setup();
    const a = created(rm, 'p1', '하늘');
    rm.addAi('p1');
    const b = created(rm, 'p2', '도윤');
    const list = rm.list();
    expect(list.map((r) => r.code).sort()).toEqual([a.code, b.code].sort());
    expect(list.find((r) => r.code === a.code)).toMatchObject({ host: '하늘', players: 2, humans: 1, max: MAX_SEATS });
    rm.leave('p2');
    expect(rm.list().map((r) => r.code)).toEqual([a.code]);
  });
});
