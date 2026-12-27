// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { railway } from '../e2e/fixtureRailway';
import { element } from '../src/dom';
import { RidePlate } from '../src/ridePlate';
import { pageBody } from './canvas.fixture';

const text = (id: string): string => element(id).textContent ?? '';
const street = (): [string, string] => [text('street-ja'), text('street-en')];

beforeEach(() => void (document.body.innerHTML = pageBody()));

describe('the plate on the line', () => {
  it('leaves the walk’s alone off it', () => {
    const plate = new RidePlate(railway);
    expect(plate.show(null)).toBeNull();
    expect(element('ride').hidden).toBe(true);
    expect(element('next').hidden).toBe(true);
  });

  it('names the station, its number and the platform with where it goes', () => {
    const plate = new RidePlate(railway);
    const head = plate.show({ at: 'platform', line: 0, station: 0, platform: '1' });
    expect(head).toEqual({ nameJa: '試験上', name: 'Test Upper', code: 'JY', number: '17' });
    expect(street()).toEqual(['1番線', 'Platform 1 · for Lower & Beyond']);
    expect(element('street-en').querySelector('.far')?.textContent).toBe(' & Beyond');
    // the walk writes its street over it, and the line writes it back
    element('street-ja').textContent = '靖国通り';
    plate.show({ at: 'platform', line: 0, station: 0, platform: '1' });
    expect(street()[0]).toBe('1番線');
  });

  it('says that nobody gets on where the trains end', () => {
    new RidePlate(railway).show({ at: 'platform', line: 0, station: 1, platform: '3' });
    expect(street()).toEqual(['3番線 降車専用', 'Platform 3 · arrivals only']);
  });

  it('names the platform of another line, with where its trains go, in the badge and colour of that line', () => {
    const plate = new RidePlate(railway);
    const accent = (): string => element('plate').style.getPropertyValue('--line');
    const sea = { platform: '5', name: 'for the Sea', nameJa: '別線 海方面', code: 'JC05', color: '#a82030' };
    const head = plate.show({ at: 'other', station: 1, ...sea });
    expect(head).toEqual({ nameJa: '試験下', name: 'Test Lower', code: 'JC', number: '05' });
    expect(street()).toEqual(['5番線 別線 海方面', 'Platform 5 · for the Sea']);
    expect(accent()).toBe('#a82030');
    // on the island's other side, and off the line
    for (const next of [{ at: 'platform', line: 0, station: 1, platform: '3' } as const, null]) {
      plate.show({ at: 'other', station: 1, ...sea });
      plate.show(next);
      expect(accent()).toBe('');
    }
  });

  it('names a gate', () => {
    const head = new RidePlate(railway).show({ at: 'gate', station: 1, ja: '試験改札', en: 'Test Gate' });
    expect(head?.number).toBe('18');
    expect(street()).toEqual(['試験改札', 'Test Gate']);
  });

  it('shows aboard the line, how far it is, what comes and which doors', () => {
    const plate = new RidePlate(railway);
    const head = plate.show({ at: 'aboard', line: 0, station: 1, state: 'next', done: 0.4, side: 1 });
    expect(head).toEqual({ nameJa: '試験線', name: 'for Lower', lead: 'Test Line · ', code: 'JY', number: '試' });
    expect(element('ride').hidden).toBe(false);
    expect(element('next').hidden).toBe(false);
    expect(element('street').hidden).toBe(true);
    const stops = () => [...element('ride-line').querySelectorAll('[aria-current]')].map((e) => e.textContent);
    expect(element('ride-line').textContent).toContain('18');
    expect(stops()).toHaveLength(1);
    expect([text('next-ja'), text('next-en')]).toEqual(['次は 試験下', 'Next: Test Lower']);
    expect([text('side-ja'), text('side-en')]).toEqual(['お出口は右側 →', 'Doors open on the right']);
    plate.show({ at: 'aboard', line: 0, station: 0, state: 'arriving', done: 0, side: -1 });
    expect([text('next-ja'), text('next-en')]).toEqual(['まもなく 試験上', 'Arriving at Test Upper']);
    expect([text('side-ja'), text('side-en')]).toEqual(['← お出口は左側', 'Doors open on the left']);
    plate.show({ at: 'aboard', line: 1, station: 0, state: 'now', done: 1, side: -1 });
    expect(text('next-ja')).toBe('ただいま 試験上');
    expect(stops()).toHaveLength(1);
  });
});
