/** A small railway for the maps: two lines, one of them there and back, that run side by side from West to Middle and then part. */
import type { RailTrack, RailwayData } from '../src/world';

const RED = { code: 'R', name: 'Red Line', nameJa: '赤線', color: '#ff0000' };
const stop = (station: number, s: number, code?: string): RailTrack['stops'][number] => ({
  station,
  platform: '1',
  sheet: 0,
  s,
  doors: 1,
  code,
});

export const railway = {
  line: { code: 'B', name: 'Blue Line', nameJa: '青線', color: '#0000ff' },
  stations: [
    { id: 'west', code: 'B1', name: 'West', nameJa: '西' },
    { id: 'middle', code: 'B2', name: 'Middle', nameJa: '中' },
    { id: 'east', code: 'B3', name: 'East', nameJa: '東' },
    // the red line's own floor of a station the blue one has too
    { id: 'under', code: 'R2', name: 'Middle', nameJa: '中' },
    { id: 'south', code: 'R3', name: 'South', nameJa: '南' },
  ],
  tracks: [
    // it goes on over both ends of the line
    { id: 'there', points: [-1500, 0, 1500, 0], stops: [stop(0, 500), stop(1, 1500), stop(2, 2500)] },
    { id: 'back', points: [1500, 10, -1500, 10], stops: [stop(2, 500), stop(1, 1500), stop(0, 2500)] },
    { id: 'red', line: RED, points: [-1000, 10, 0, 10, 0, 1010], stops: [stop(0, 0, 'R1'), stop(3, 1000), stop(4, 2000)] },
  ],
} as unknown as RailwayData;
