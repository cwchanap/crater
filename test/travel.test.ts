// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { element } from '../src/dom';
import { FastTravel, travelBoard, type Destination } from '../src/travel';
import type { District } from '../src/world';
import { pageBody } from './canvas.fixture';

const GATE: Destination = { lines: ['門', 'Gate'], district: 'north' };
const PARK: Destination = { lines: ['公園', 'Park'], district: 'south' };

function setup() {
  let time = 0;
  const log: string[] = [];
  const panel = { show: (to: Destination) => log.push(`dark ${to.lines.join(' ')}`), hide: () => log.push('light') };
  const travel = new FastTravel(panel, () => time);
  const state = { ready: false };
  const trip = (place: string) => ({ move: () => log.push(`at ${place}`), ready: () => state.ready });
  /** Runs frames until `ms` after now. */
  const run = (ms: number): void => {
    for (const end = time + ms; time < end;) {
      time += 10;
      travel.update();
    }
  };
  return { travel, log, state, trip, run };
}

afterEach(() => vi.restoreAllMocks());

describe('fast travel', () => {
  it('moves once the view is dark and lifts when the place is there', () => {
    const { travel, log, state, trip, run } = setup();
    travel.start(GATE, trip('gate'));
    run(240);
    expect(log).toEqual(['dark 門 Gate']);
    run(1000);
    expect(log).toEqual(['dark 門 Gate', 'at gate']);
    expect(travel.active).toBe(true);
    state.ready = true;
    run(10);
    expect(log.at(-1)).toBe('light');
    expect(travel.active).toBe(false);
  });

  it('stays dark a moment even when the place arrives quickly', () => {
    const { travel, state, trip, run } = setup();
    travel.start(GATE, trip('gate'));
    run(260);
    state.ready = true;
    run(300);
    expect(travel.active).toBe(true);
    run(60);
    expect(travel.active).toBe(false);
  });

  it('lifts right after the fade when the place is there already', () => {
    const { travel, state, trip, run, log } = setup();
    state.ready = true;
    travel.start(GATE, trip('gate'));
    run(250);
    expect(log).toEqual(['dark 門 Gate', 'at gate', 'light']);
    expect(travel.active).toBe(false);
  });

  it('gives up waiting after 12 seconds', () => {
    const { travel, trip, run } = setup();
    travel.start(GATE, trip('gate'));
    run(11_900);
    expect(travel.active).toBe(true);
    run(110);
    expect(travel.active).toBe(false);
  });

  it('goes to the second place when asked again on the way', () => {
    const { travel, log, state, trip, run } = setup();
    travel.start(GATE, trip('gate'));
    run(500);
    travel.start(PARK, trip('park'));
    run(10);
    expect(log).toEqual(['dark 門 Gate', 'at gate', 'dark 公園 Park', 'at park']);
    state.ready = true;
    run(600);
    expect(log.at(-1)).toBe('light');
    expect(log.filter((line) => line === 'light')).toHaveLength(1);
  });

  it('waits for the view to be dark when asked again while it still darkens', () => {
    const { travel, log, trip, run } = setup();
    travel.start(GATE, trip('gate'));
    run(100);
    travel.start(PARK, trip('park'));
    run(240);
    expect(log).toEqual(['dark 門 Gate', 'dark 公園 Park']);
    run(10);
    expect(log.at(-1)).toBe('at park');
  });

  it('keeps time by the clock of the page', () => {
    let time = 5000;
    vi.spyOn(performance, 'now').mockImplementation(() => time);
    const move = vi.fn();
    const travel = new FastTravel({ show: () => {}, hide: () => {} });
    travel.start(GATE, { move, ready: () => true });
    time += 249;
    travel.update();
    expect(move).not.toHaveBeenCalled();
    time += 1;
    travel.update();
    expect(move).toHaveBeenCalledOnce();
    expect(travel.active).toBe(false);
  });

  it('can be called off', () => {
    const { travel, log, trip, run } = setup();
    travel.cancel();
    travel.start(GATE, trip('gate'));
    travel.cancel();
    run(1000);
    expect(log).toEqual(['dark 門 Gate', 'light']);
  });
});

describe('the travel board', () => {
  const district = (id: string, code: string, name: string, nameJa: string): District => ({ id, code, name, nameJa, box: [0, 0, 1, 1] });
  const districts = [district('north', 'SJ', 'Shinjuku', '新宿'), district('south', 'SB', 'Shibuya', '渋谷')];

  const board = () => {
    document.body.innerHTML = pageBody();
    const panel = travelBoard(districts);
    const stops = [...element('travel-line').children] as HTMLElement[];
    const marked = (): (string | null)[] => stops.map((stop) => stop.ariaCurrent);
    return { panel, stops, marked };
  };

  it('has the line with a stop for each district, and is out of sight until a trip', () => {
    const { stops } = board();
    expect(stops.map((stop) => stop.querySelector('b')!.textContent)).toEqual(['SJ', 'SB']);
    expect(element('travel').hidden).toBe(true);
  });

  it('says where to, with the stop of its district marked', () => {
    const { panel, marked } = board();
    panel.show(PARK);
    expect(element('travel').hidden).toBe(false);
    expect([element('travel-name').textContent, element('travel-about').textContent]).toEqual(['公園', 'Park']);
    expect(element('travel-name').lang).toBe('ja');
    // no name of a place, so not in Japanese
    panel.show({ lines: ['Good morning', ''], said: true, district: '' });
    expect(element('travel-name').lang).toBe('en');
    panel.show(PARK);
    expect(element('travel-name').lang).toBe('ja');
    expect(marked()).toEqual([null, 'true']);
    panel.hide();
    expect(element('travel').hidden).toBe(true);
    panel.show(GATE);
    expect([element('travel-name').textContent, element('travel-about').textContent]).toEqual(['門', 'Gate']);
    expect(marked()).toEqual(['true', null]);
  });

  it('has the line of the city one travels to', () => {
    document.body.innerHTML = pageBody();
    const osaka = { ...district('minami', 'NM', 'Namba', '難波'), box: [-20_000, 0, -19_000, 1] } satisfies District;
    const panel = travelBoard([...districts, osaka]);
    const codes = (): (string | null)[] => [...element('travel-line').querySelectorAll('b')].map((stop) => stop.textContent);
    expect(codes()).toEqual(['SJ', 'SB']);
    panel.show({ lines: ['橋', 'Bridge'], district: 'minami' });
    expect(codes()).toEqual(['NM']);
    expect(element('travel-line').querySelector<HTMLElement>('.stop')!.ariaCurrent).toBe('true');
    panel.show(PARK);
    expect(codes()).toEqual(['SJ', 'SB']);
  });

  it('puts the buttons of the game out of reach, by keyboard too, until the dark lifts', () => {
    const { panel } = board();
    panel.show(PARK);
    expect(element('hud').inert).toBe(true);
    expect(element('hud').contains(element('use'))).toBe(true);
    panel.hide();
    expect(element('hud').inert).toBe(false);
  });
});
