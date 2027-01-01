// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { Railway } from '../src/railway';
import { railway } from '../e2e/fixtureRailway';
import type { Places } from '../src/places';
import type { Player } from '../src/player';
import { Sound } from '../src/sound';

const street = { position: { x: 0, z: 0 }, sheet: null } as Player;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('alternates steps as the legs swing, keeping quiet in the air and on a bike', () => {
  const sound = new Sound();
  const play = vi.spyOn(sound, 'play');
  const player = { speed: 3, footfall: 1, ride: null, hop: 0, sheet: null } as Player;
  sound.update(player, null);
  sound.update(player, null);
  Object.assign(player, { footfall: 2 });
  sound.update(player, null);
  Object.assign(player, { footfall: 3, hop: 0.4 });
  sound.update(player, null);
  Object.assign(player, { footfall: 4, hop: 0 });
  sound.update(player, null);
  Object.assign(player, { footfall: 5, ride: {} });
  sound.update(player, null);
  expect(play.mock.calls.map(([name]) => name)).toEqual(['step1', 'step2', 'land']);
});

it('skips landings and footsteps that happened while the page was hidden', () => {
  const sound = new Sound();
  const play = vi.spyOn(sound, 'play');
  const player = { speed: 3, footfall: 0, ride: null, hop: 0.4, sheet: null } as Player;
  sound.update(player, null);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  Object.assign(player, { hop: 0, footfall: 1 });
  sound.update(player, null);
  hidden.mockRestore();
  sound.update(player, null);
  expect(play).not.toHaveBeenCalled();
  Object.assign(player, { footfall: 2 });
  sound.update(player, null);
  expect(play.mock.calls.map(([name]) => name)).toEqual(['step1']);
});

it('lets the walk start silently when the browser cannot create an audio context', () => {
  document.body.innerHTML = '<button id="sound"><span id="sound-state"></span></button>';
  const unavailable = vi.fn(function () {
    throw new Error('Audio unavailable');
  });
  vi.stubGlobal('AudioContext', unavailable);
  new Sound({ './sfx/click.mp3': 'click' }).start();
  expect(document.querySelector('button')!.disabled).toBe(true);
  expect(document.getElementById('sound-state')!.textContent).toBe('None here');
  document.dispatchEvent(new Event('visibilitychange'));
  expect(unavailable).toHaveBeenCalledOnce();
  expect(document.getElementById('sound-state')!.textContent).toBe('None here');
});

it('honours a saved mute before loading files and keeps the same loops across mute and tab changes', async () => {
  document.body.innerHTML = '<button id="sound"><span id="sound-state"></span></button>';
  const button = document.querySelector('button')!;
  localStorage.setItem('crater.sound', 'off');
  const start = vi.fn();
  const stop = vi.fn();
  let state = 'running';
  const suspend = vi.fn();
  const resume = vi.fn(async () => {});
  const param = () => ({ value: 0, setTargetAtTime: vi.fn() });
  vi.stubGlobal(
    'AudioContext',
    class {
      get state() {
        return state;
      }
      currentTime = 0;
      resume = resume;
      suspend = suspend;
      decodeAudioData = async () => ({});
      createBufferSource = () => ({ connect: (to: GainNode) => to, start, stop, context: this, playbackRate: param() });
      createGain = () => ({ gain: param(), connect: vi.fn() });
    },
  );
  const fetch = vi.fn(async () => new Response());
  vi.stubGlobal('fetch', fetch);
  const names = ['street', 'station', 'store', 'bike', 'click', 'basket'];
  const sound = new Sound(Object.fromEntries(names.map((name) => [`./sfx/${name}.mp3`, name])));
  sound.start();
  expect(button.textContent).toBe('Off');
  expect(fetch).not.toHaveBeenCalled();
  button.click();
  await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(5));
  expect(localStorage.getItem('crater.sound')).toBe('on');
  sound.update({ speed: 9, ride: {}, hop: 0, footfall: 0, sheet: null } as Player, null);
  sound.play('basket', 0.3, 1, 1.6);
  expect(start).toHaveBeenLastCalledWith(1.6);
  expect(start).toHaveBeenCalledTimes(6);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(suspend).toHaveBeenCalledOnce();
  expect(stop).toHaveBeenCalledTimes(2); // click and scheduled shot, never the four loops
  stop.mockClear();
  state = 'suspended';
  document.dispatchEvent(new KeyboardEvent('keydown'));
  expect(resume).toHaveBeenCalledOnce();
  hidden.mockRestore();
  document.dispatchEvent(new Event('visibilitychange'));
  expect(resume).toHaveBeenCalledTimes(2);
  document.dispatchEvent(new PointerEvent('pointerdown'));
  state = 'interrupted';
  document.dispatchEvent(new KeyboardEvent('keydown'));
  expect(resume).toHaveBeenCalledTimes(4);
  state = 'running';
  document.dispatchEvent(new KeyboardEvent('keydown'));
  expect(resume).toHaveBeenCalledTimes(4);
  sound.play('basket');
  sound.stopShots();
  expect(stop).toHaveBeenCalledOnce();
  stop.mockClear();
  sound.play('basket');
  button.click();
  expect(stop).toHaveBeenCalledOnce();
  state = 'suspended';
  document.dispatchEvent(new PointerEvent('pointerdown'));
  expect(resume).toHaveBeenCalledTimes(4);
  sound.click();
  sound.play('basket');
  expect(start).toHaveBeenCalledTimes(8);
  expect(localStorage.getItem('crater.sound')).toBe('off');
});

it('plays the stop sequence once beside the train, skips distant trains and omits the terminal jingle', () => {
  const sound = new Sound();
  const play = vi.spyOn(sound, 'play').mockImplementation(() => {});
  Object.assign(sound, { context: {} });
  const rail = new Railway(railway, {} as Places, 0, street, { pay: () => true, tell: () => {} });
  const { timetable, track, data } = rail.lines[0];
  function listen(stop: number, distance: number, fps = 60) {
    play.mockClear();
    const [x, z] = track.at(data.stops[stop].s);
    const arrival = timetable.when(stop, 0);
    rail.clock = arrival - 4;
    for (let tick = -4 * fps + 1; tick <= 21 * fps; tick++) {
      const previousClock = rail.clock;
      rail.clock = arrival + tick / fps;
      const train = rail.trains().find((t) => t.line === 0 && t.run.n === 0)!;
      sound.trains(rail, [train], { x: x + distance, y: 0, z }, previousClock);
    }
    return play.mock.calls.map(([name]) => name);
  }
  for (const fps of [10, 30, 60]) expect(listen(0, 0, fps)).toEqual(['brake', 'open', 'Shinjuku', 'chime', 'close', 'depart']);
  expect(listen(0, 500)).toEqual([]);
  expect(listen(1, 0)).toEqual(['brake', 'open', 'chime', 'close', 'depart']);
});

it('hears a train in its tunnel from the platform and not from the street, but one in a cutting from there too', () => {
  const sound = new Sound();
  const play = vi.spyOn(sound, 'play').mockImplementation(() => {});
  Object.assign(sound, { context: {} });
  function loudest(rails: number, y: number): number {
    play.mockClear();
    const tracks = railway.tracks.map((t) => ({ ...t, heights: t.points.slice(0, t.points.length / 2).map(() => rails) }));
    const rail = new Railway({ ...railway, tracks }, {} as Places, 0, street, { pay: () => true, tell: () => {} });
    const { timetable, track, data } = rail.lines[0];
    const [x, z] = track.at(data.stops[0].s);
    rail.clock = timetable.when(0, 0) + 20;
    sound.trains(
      rail,
      rail.trains().filter((t) => t.line === 0 && t.run.n === 0),
      { x, y, z },
      rail.clock - 24,
    );
    return Math.max(0, ...play.mock.calls.map(([, volume]) => volume ?? 0));
  }
  const near = loudest(-12.3, -11.2);
  expect(near).toBeGreaterThan(0.2);
  expect(loudest(-12.3, 0)).toBe(0);
  // from the hall between them it is fainter
  expect(loudest(-12.3, -5.6)).toBeGreaterThan(0);
  expect(loudest(-12.3, -5.6)).toBeLessThan(near);
  // one platform over the other, as at Akasaka-mitsuke: each hears its own train well and the other's by half at most
  const [upper, lower] = [-11.2, -16.8];
  for (const [own, other] of [
    [upper, lower],
    [lower, upper],
  ]) {
    expect(loudest(own - 1.13, own)).toBe(near);
    expect(loudest(other - 1.13, own)).toBeGreaterThan(0);
    expect(loudest(other - 1.13, own)).toBeLessThan(near * 0.51);
  }
  // Yotsuya, and a viaduct
  expect(loudest(-5.2, 0)).toBe(near);
  expect(loudest(6.16, 0)).toBe(near);
});

it('hears a train that goes back open and shut its doors once', () => {
  const sound = new Sound();
  const play = vi.spyOn(sound, 'play').mockImplementation(() => {});
  Object.assign(sound, { context: {} });
  const [there, other] = railway.tracks;
  const [first, last] = there.stops;
  const length = Math.abs(there.points[3] - there.points[1]);
  // back along the same rails, from the platform where the train came in
  const stops = [last, first].map((stop) => ({ ...stop, s: length - stop.s, doors: -stop.doors as 1 | -1 }));
  const [x0, z0, x1, z1] = there.points;
  const back = { ...other, id: 'back', points: [x1, z1, x0, z0], stops, after: 0, dwell: 30 };
  const rail = new Railway({ ...railway, tracks: [there, back] }, {} as Places, 0, street, { pay: () => true, tell: () => {} });
  const [came, goes] = rail.lines;
  const [x, z] = came.track.at(last.s);
  const leaves = goes.timetable.departs(0, 0);
  for (const fps of [10, 60]) {
    play.mockClear();
    rail.clock = came.timetable.when(1, 0) - 4;
    while (rail.clock < leaves + 1) {
      const previousClock = rail.clock;
      rail.clock += 1 / fps;
      sound.trains(
        rail,
        rail.trains().filter(({ run }) => run.n === 0),
        { x, y: 0, z },
        previousClock,
      );
    }
    expect(play.mock.calls.map(([name]) => name)).toEqual(['brake', 'open', 'Yoyogi', 'chime', 'close', 'depart']);
  }
});

it('announces the stop and correct door side in both directions, and only the matching service on the platform', () => {
  const sound = new Sound();
  const play = vi.spyOn(sound, 'play').mockImplementation(() => {});
  Object.assign(sound, { context: {} });
  const local = {
    ...railway.tracks[0],
    stops: railway.tracks[0].stops.map((stop, i) => ({ ...stop, code: i ? 'JB11' : 'JB10' })),
  };
  const rail = new Railway({ ...railway, tracks: [...railway.tracks, local] }, {} as Places, 0, street, {
    pay: () => true,
    tell: () => {},
  });
  const place = vi.spyOn(rail, 'place');
  function listen(line: number, aboard: boolean) {
    play.mockClear();
    const { timetable, track, data } = rail.lines[line];
    const [x, z] = track.at(data.stops[1].s);
    Object.assign(rail, { aboard: aboard ? { line, run: 0 } : null });
    const arrival = timetable.when(1, 0);
    for (let t = -32; t <= 12; t += 0.25) {
      rail.clock = arrival + t;
      const train = rail.trains().find((train) => train.line === line && train.run.n === 0)!;
      sound.trains(rail, [train], { x, y: 0, z }, rail.clock - 0.25);
    }
    return play.mock.calls.map(([name]) => name);
  }
  expect(listen(0, true)).toEqual(['nextYoyogi', 'right', 'brake', 'atYoyogi', 'open']);
  expect(listen(1, true)).toEqual(['nextShinjuku', 'left', 'brake', 'atShinjuku', 'open']);
  place.mockReturnValue({ at: 'platform', line: 0, station: 1, platform: '3' });
  expect(listen(0, false)).toEqual(['approach', 'brake', 'open', 'closing']);
  expect(listen(1, false)).toEqual(['brake', 'open']);
  // Chuo-Sobu shares the same station records with Yamanote in Shinjuku and Yoyogi.
  place.mockReturnValue({ at: 'platform', line: 2, station: 1, platform: '3' });
  expect(listen(2, false)).toEqual(['brake', 'open']);
  expect(listen(2, true)).toEqual(['brake', 'open']);
});
