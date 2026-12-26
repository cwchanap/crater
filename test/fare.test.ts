import { describe, expect, it } from 'vitest';
import { goesOut, Ticket } from '../src/fare';

/** A gate along x from -2 to 2 at z = 0, the way out towards -z. */
const gate = { line: [-2, 0, 2, 0] as [number, number, number, number], out: [0, -1] as [number, number] };
const at = (x: number, z: number): { x: number; z: number } => ({ x, z });

describe('a gate', () => {
  it('is gone out by only across its line, the way out', () => {
    expect(goesOut(gate, at(0, 0.5), at(0, -0.5))).toBe(true);
    expect(goesOut(gate, at(0, -0.5), at(0, 0.5))).toBe(false);
    expect(goesOut(gate, at(3, 0.5), at(3, -0.5))).toBe(false);
    expect(goesOut(gate, at(0, 1.5), at(0, 0.5))).toBe(false);
  });
});

describe('the fare', () => {
  const fares = [
    [0, 155, 199],
    [155, 0, 155],
    [199, 155, 0],
  ];

  it('is from where the ride began to the gate gone out by, once', () => {
    const ticket = new Ticket(fares);
    ticket.board(0);
    ticket.board(1);
    expect(ticket.leave(2)).toEqual({ from: 0, yen: 199 });
    expect(ticket.leave(2)).toBeNull();
  });

  it('is nothing without a ride, or back where it began, or after being moved away', () => {
    const ticket = new Ticket(fares);
    expect(ticket.leave(1)).toBeNull();
    ticket.board(1);
    expect(ticket.leave(1)).toBeNull();
    ticket.board(1);
    ticket.drop();
    expect(ticket.leave(2)).toBeNull();
  });
});
