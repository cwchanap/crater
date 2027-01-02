import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Dining } from '../src/dining';
import { RAMEN, type Meal } from '../src/meals';
import type { Words } from '../src/language';
import type { MoveIntent, Player } from '../src/player';
import { StoreRooms } from '../src/storeRooms';
import type { StoreKind, StoreSpot, StoresData } from '../src/world';

/** Room for one: its stool is 1 m from where one stands, and faces the counter on the right. */
const STOOL: StoreSpot = {
  ...{ id: 'stool-1', kind: 'seat', x: -0.5, z: -2, w: 0, d: 0 },
  seat: { x: 0.5, y: 0.72, z: -2, yaw: -90, dish: [1, 1, -2] },
};
const ramen: StoreKind = { size: [5, 8, 2.9], door: [-2, -0.4], spots: [STOOL], labels: [] };
/** The second one's front faces +x. */
const data: StoresData = {
  kinds: { ramen },
  sites: [
    { kind: 'ramen', name: 'facing south', x: 0, z: 0, yaw: 0 },
    { kind: 'ramen', name: 'facing east', x: 40, z: 10, yaw: Math.PI / 2 },
  ],
};
const [SHOYU, MISO] = RAMEN;
const still: MoveIntent = { x: 0, y: 0, run: false, jump: false };
const ahead: MoveIntent = { ...still, y: 1 };

let purse: number;
let player: {
  ground: number;
  seated: boolean;
  rest: ReturnType<typeof vi.fn<Player['rest']>>;
  rise: ReturnType<typeof vi.fn<Player['rise']>>;
  dine: ReturnType<typeof vi.fn<Player['dine']>>;
};
let on: {
  tell: ReturnType<typeof vi.fn<(words: Words) => void>>;
  sat: ReturnType<typeof vi.fn<(yaw: number, side: 1 | -1) => void>>;
  served: ReturnType<typeof vi.fn<() => void>>;
  ate: ReturnType<typeof vi.fn<(store: number, meal: Meal) => void>>;
};
let dining: Dining;
let kept: Record<string, string>;

beforeEach(() => {
  purse = 5000;
  player = {
    ground: 0.1,
    seated: false,
    rest: vi.fn<Player['rest']>(() => void (player.seated = true)),
    rise: vi.fn<Player['rise']>(() => void (player.seated = false)),
    dine: vi.fn<Player['dine']>(),
  };
  on = {
    tell: vi.fn<(words: Words) => void>(),
    sat: vi.fn<(yaw: number, side: 1 | -1) => void>(),
    served: vi.fn<() => void>(),
    ate: vi.fn<(store: number, meal: Meal) => void>(),
  };
  kept = {};
  dining = open();
});

/** The game as it starts, with what was kept from before. */
function open(sites = data.sites): Dining {
  const spend = (yen: number): boolean => purse >= yen && ((purse -= yen), true);
  const storage = { getItem: (key: string) => kept[key] ?? null, setItem: (key: string, value: string) => void (kept[key] = value) };
  return new Dining(new StoreRooms({ ...data, sites }), { spend }, player, on, () => storage);
}

/** Lets `seconds` go by at the stool of `store`. */
function wait(seconds: number, store = 0): void {
  for (let t = 0; t < seconds; t += 0.05) dining.update(0.05, store, STOOL);
}
/** Sits down in `store` with a ticket for `meal`. */
function sit(store = 0, meal = SHOYU): void {
  dining.buy(store, meal);
  dining.update(0, store, STOOL);
  dining.use();
}

describe('a meal ticket', () => {
  it('is paid for, and good only where it was bought', () => {
    expect(dining.buy(0, MISO)).toBe(true);
    expect([purse, dining.owed(0), dining.owed(1), dining.owed(null)]).toEqual([5000 - MISO.price, MISO, null, null]);
  });

  it('stays good while another restaurant sells and serves one', () => {
    dining.buy(0, MISO);
    sit(1);
    wait(3, 1);
    expect(dining.dish?.meal).toBe('shoyu');
    dining.use();
    wait(6, 1);
    dining.use();
    expect([dining.owed(0), dining.owed(1)]).toEqual([MISO, null]);
  });

  it('is kept for the next time the game is played, until its meal is begun', () => {
    dining.buy(1, MISO);
    expect(open().owed(1)).toBe(MISO);
    // in a city with other stores in it too, it is still for the same restaurant
    const more = open([{ ...data.sites[0], x: -40 }, ...data.sites]);
    expect([more.owed(0), more.owed(1), more.owed(2)]).toEqual([null, null, MISO]);
    dining.update(0, 1, STOOL);
    dining.use();
    wait(3, 1);
    // on the table, and untouched
    expect(open().owed(1)).toBe(MISO);
    dining.use();
    expect(open().owed(1)).toBeNull();
    wait(6, 1);
    // the bowl is empty, and they have not got up
    expect([dining.dish?.left, player.seated, open().owed(1)]).toEqual([0, true, null]);
  });

  it('is not made up from what cannot be read', () => {
    for (const bad of ['{', 'null', '[]', '{"0,0":"no such dish"}']) {
      kept = { 'crater.tickets': bad };
      expect(open().owed(0)).toBeNull();
    }
  });

  it('is not sold to a purse that is short', () => {
    purse = 900;
    expect([dining.buy(0, SHOYU), purse, dining.owed(0)]).toEqual([false, 900, null]);
  });
});

describe('taking a seat', () => {
  it('leaves the place on the floor known that they get up to', () => {
    expect(dining.standing).toBeNull();
    sit(1);
    const { x, z } = dining.standing!;
    expect([x, z]).toEqual([expect.closeTo(38), expect.closeTo(10.5)]);
    dining.steer(ahead);
    expect(player.rise).toHaveBeenCalledWith(x, z);
    expect(dining.standing).toBeNull();
  });

  it('needs one within reach', () => {
    dining.update(0, 0, null);
    expect([dining.prompt, dining.use()]).toEqual([null, false]);
    dining.update(0, 0, { ...STOOL, id: 'machine', kind: 'ticket' });
    expect(dining.prompt).toBeNull();
  });

  it('needs a ticket first', () => {
    dining.update(0, 0, STOOL);
    expect([dining.prompt?.[1], dining.use()]).toEqual(['Take a seat', true]);
    expect(player.rest).not.toHaveBeenCalled();
    expect(on.tell.mock.lastCall?.[0][1]).toBe('Buy a meal ticket at the machine by the door first.');
  });

  it('puts the player on it, facing the table, however the restaurant stands', () => {
    sit(1);
    const [x, z, y, yaw] = player.rest.mock.calls[0];
    // looking west into that one, north is on the right: that way the counter is
    expect([x, z, y, yaw]).toEqual([38, 9.5, 0.62, 0].map((n) => expect.closeTo(n)));
    // the door and the ticket machine are close by on the right
    expect(on.sat).toHaveBeenCalledWith(expect.closeTo(0), -1);
    expect(on.tell.mock.lastCall?.[0][1]).toBe('Your soy sauce ramen will be right with you.');
  });

  it('is seen from the right where nothing stands there', () => {
    const inner = { ...STOOL, z: -5, seat: { ...STOOL.seat!, z: -5 } };
    const booth = { ...STOOL, seat: { ...STOOL.seat!, yaw: 0 } };
    // at a counter on the left, the front is on the left too
    const left = { ...STOOL, seat: { ...STOOL.seat!, yaw: 90 } };
    for (const spot of [inner, booth, left]) {
      dining.buy(0, SHOYU);
      dining.update(0, 0, spot);
      dining.use();
      expect(on.sat).toHaveBeenLastCalledWith(expect.anything(), 1);
      dining.steer(ahead);
    }
  });
});

describe('a meal', () => {
  it('comes after a while, is eaten bite by bite, and ends the ticket', () => {
    sit();
    expect([dining.prompt, dining.dish]).toEqual([null, null]);
    wait(3);
    expect(on.served).toHaveBeenCalledTimes(1);
    expect(dining.dish).toEqual({ meal: 'shoyu', at: [1, 1, -2], yaw: expect.closeTo(-Math.PI / 2), left: 1 });
    expect(dining.prompt?.[1]).toBe('Eat the soy sauce ramen');
    dining.use();
    const left: number[] = [];
    for (let i = 0; i < 6; i++) {
      wait(0.9);
      left.push(dining.dish!.left);
    }
    expect(left).toEqual([...left].sort((a, b) => b - a));
    expect(left[0]).toBeLessThan(1);
    expect(left[4]).toBeGreaterThan(0);
    // the hand goes all the way from the dish to the mouth
    const bites = player.dine.mock.calls.map((call) => call[1]);
    expect([Math.min(...bites), Math.max(...bites)]).toEqual([expect.closeTo(0, 1), expect.closeTo(1, 1)]);
    expect(player.dine.mock.calls[0][0]).toBeCloseTo(0.9);
    wait(1);
    expect([dining.dish?.left, dining.prompt?.[1]]).toEqual([0, 'Get up']);
    dining.use();
    expect(player.rise).toHaveBeenCalledWith(-0.5, -2);
    expect([dining.dish, dining.owed(0)]).toEqual([null, null]);
  });

  it('keeps the player on the seat, who gets up by walking off', () => {
    expect(dining.steer(ahead)).toBe(ahead);
    sit();
    expect(dining.steer(still)).toEqual(still);
    expect(player.seated).toBe(true);
    expect(dining.steer(ahead)).toEqual(still);
    expect(player.seated).toBe(false);
    // it was not touched, so the ticket is still good
    expect(dining.owed(0)).toBe(SHOYU);
    dining.use();
    dining.steer({ ...still, jump: true });
    expect(player.seated).toBe(false);
  });

  it('is not left with a mouthful', () => {
    sit();
    wait(3);
    dining.use();
    wait(1);
    expect([dining.prompt, dining.steer(ahead), player.seated]).toEqual([null, still, true]);
  });

  it('ends when the player is taken elsewhere', () => {
    sit();
    wait(3);
    player.seated = false;
    dining.update(0.05, null, null);
    expect([dining.dish, dining.prompt, dining.owed(0)]).toEqual([null, null, SHOYU]);
  });
});

it('tells of a dish at its first bite, and not before', () => {
  sit(1, MISO);
  wait(3, 1);
  expect(on.served).toHaveBeenCalledOnce();
  expect(on.ate).not.toHaveBeenCalled();
  dining.use();
  expect(on.ate).toHaveBeenCalledExactlyOnceWith(1, MISO);
});
