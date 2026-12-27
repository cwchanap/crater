/** One shift at work, wherever that is: its clock, which runs far ahead of the city's, and what it has brought in. */
import type { Hours, Job } from './jobs';

/** s of play that an hour at work takes: eight of them are three minutes. */
export const HOUR = 22.5;

export class Shift {
  /** Customers served, and those of them who did not have to wait long. */
  served = 0;
  prompt = 0;
  private seconds = 0;

  constructor(
    readonly job: Job,
    readonly hours: Hours,
  ) {}

  update(dt: number): void {
    this.seconds = Math.min(this.seconds + dt, this.hours.length * HOUR);
  }

  serve(prompt: boolean): void {
    this.served++;
    if (prompt) this.prompt++;
  }

  /** 0 at its start to 1 at its end. */
  get progress(): number {
    return this.seconds / (this.hours.length * HOUR);
  }

  get over(): boolean {
    return this.progress >= 1;
  }

  /** The time there, which goes on in steps of five minutes. */
  get clock(): string {
    const minutes = Math.floor((this.seconds / HOUR) * 12 + 1e-6) * 5;
    return `${(this.hours.from + Math.floor(minutes / 60)) % 24}:${String(minutes % 60).padStart(2, '0')}`;
  }

  /** The hours worked so far, in tenths. */
  get worked(): number {
    return Math.floor((this.seconds / HOUR) * 10 + 1e-6) / 10;
  }

  get wages(): number {
    return Math.round(this.worked * this.hours.wage);
  }

  get allowance(): number {
    return this.prompt * this.job.bonus;
  }

  get pay(): number {
    return this.wages + this.allowance;
  }
}
