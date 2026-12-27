import { describe, expect, it } from 'vitest';
import { freeSpot, type Box } from '../src/freeSpot';

const box = (left: number, top: number, width: number, height: number): Box => ({ left, top, width, height });
const area = box(0, 0, 400, 300);
const at = (wanted: Box, ...taken: Box[]): number[] => {
  const { left, top } = freeSpot(wanted, taken, area, 10);
  return [left, top];
};

describe('a free spot on the screen', () => {
  it('is where it was wanted, if nothing is there', () => {
    expect(at(box(100, 100, 50, 20))).toEqual([100, 100]);
    expect(at(box(100, 100, 50, 20), box(160, 100, 50, 20))).toEqual([100, 100]);
  });

  it('lies within the area', () => {
    expect(at(box(-30, 500, 50, 20))).toEqual([0, 280]);
  });

  it('is the nearest one beside, over or under what is in the way', () => {
    const wall = box(100, 100, 100, 100);
    expect(at(box(120, 170, 50, 20), wall)).toEqual([120, 210]);
    expect(at(box(120, 105, 50, 20), wall)).toEqual([120, 70]);
    expect(at(box(170, 140, 50, 20), wall)).toEqual([210, 140]);
  });

  it('is over what reaches down to the edge, and past more than one thing', () => {
    const map = box(0, 200, 150, 100);
    expect(at(box(20, 250, 50, 20), map)).toEqual([20, 170]);
    expect(at(box(20, 250, 50, 20), map, box(20, 170, 50, 20))).toEqual([80, 170]);
  });

  it('stays put where there is no room at all', () => {
    expect(at(box(100, 100, 50, 20), area)).toEqual([100, 100]);
  });
});
