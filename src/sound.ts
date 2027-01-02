/** One mix for the walk. The city keeps playing across the thresholds of shops and station stairs. */
import type { GameCue } from './games/miniGame';
import { element } from './dom';
import { onLanguage, t } from './language';
import { clamp, smooth } from './math';
import type { Player } from './player';
import { ARRIVING, type Railway, type Train } from './railway';
import { OPENS, SHUT, SWING } from './timetable';
import { CRUISE } from './ride';

const files = import.meta.glob<string>('./sfx/*.mp3', { eager: true, query: '?url&no-inline', import: 'default' });
const loops = ['street', 'station', 'store', 'bike', 'dayRoom', 'nightRoom', 'car', 'pass'];
type Melody = 'Shinjuku' | 'Yoyogi' | 'Harajuku' | 'Shibuya';
const variants: Partial<Record<Cue, number>> = { coin: 3, food: 3, burst: 4, block: 3, pencil: 3 };
type Cue =
  | Melody
  | GameCue
  | 'tap'
  | 'scan'
  | 'drawer'
  | 'coin'
  | 'pickup'
  | 'putdown'
  | 'stock'
  | 'doorbell'
  | 'clockOut'
  | `next${Melody}`
  | `at${Melody}`
  | 'left'
  | 'right'
  | 'approach'
  | 'closing'
  | 'click'
  | 'basket'
  | 'pay'
  | 'lock'
  | 'land'
  | `step${number}`
  | 'lift'
  | 'enter'
  | 'exit'
  | 'stamp'
  | 'bed'
  | 'morning'
  | 'evening'
  | 'gate'
  | 'open'
  | 'close'
  | 'chime'
  | 'brake'
  | 'depart';
const jingles: Record<string, Melody> = { JY17: 'Shinjuku', JY18: 'Yoyogi', JY19: 'Harajuku', JY20: 'Shibuya' };
const preference = 'crater.sound';
/** m of ground between someone's floor and a train's platform from which it sounds fainter, and is not heard. */
const MUFFLED = [4.2, 7] as const;
/** m: how high a platform is over its rails. */
const PLATFORM = 1.13;

export class Sound {
  private context?: AudioContext;
  private enabled = true;
  private readonly clips = new Map<string, AudioBuffer>();
  private readonly playing = new Map<string, { source: AudioBufferSourceNode; volume: GainNode; level: number; rate: number }>();
  private readonly shots = new Set<AudioBufferSourceNode>();
  private readonly takes = new Map<Cue, number>();
  private foot = 0;
  private airborne = false;
  private step = 0;

  constructor(private readonly assets: Record<string, string> = files) {}

  /** Called by Start walking, while the browser allows audio. Never hold up the game for a download. */
  start(): void {
    const button = element<HTMLButtonElement>('sound');
    const write = (): void => {
      const on = this.enabled ? t(['オン', 'On', '開']) : t(['オフ', 'Off', '關']);
      element('sound-state').textContent = button.disabled ? t(['なし', 'None here', '無']) : on;
    };
    onLanguage(write);
    const none = (): void => {
      button.disabled = true;
      button.setAttribute('aria-pressed', 'false');
      write();
    };
    const sync = (confirm = false): void => {
      if (button.disabled) return;
      button.setAttribute('aria-pressed', String(this.enabled));
      write();
      if (!this.enabled || document.hidden) {
        // Suspending the audio clock alone would replay old cues when sound returns.
        this.stopShots();
        void this.context?.suspend();
        return;
      }
      if (!this.context) {
        try {
          this.context = new AudioContext();
        } catch {
          this.enabled = false;
          none();
          return;
        }
        // The first press is confirmed when the click sample loads.
        for (const [path, url] of Object.entries(this.assets)) {
          const name = path.slice('./sfx/'.length, -4);
          this.load(this.context, name, url).catch(() => console.warn(`Could not load sound: ${name}`));
        }
        confirm = false;
      }
      void this.resume(confirm);
    };
    if (!window.AudioContext || !Object.keys(this.assets).length) {
      none();
      return;
    }
    try {
      this.enabled = localStorage.getItem(preference) !== 'off';
    } catch {
      // A sandboxed frame may have no storage.
    }
    button.addEventListener('click', () => {
      this.enabled = !this.enabled;
      sync(true);
      try {
        localStorage.setItem(preference, this.enabled ? 'on' : 'off');
      } catch {
        // The setting lasts for this walk.
      }
    });
    document.addEventListener('visibilitychange', () => sync());
    // Calls and voice assistants can interrupt audio without hiding the page.
    const resumeOnInput = (): void => {
      if (this.enabled && !document.hidden && this.context && this.context.state !== 'running') void this.resume();
    };
    document.addEventListener('pointerdown', resumeOnInput, true);
    document.addEventListener('touchend', resumeOnInput, true);
    document.addEventListener('keydown', resumeOnInput, true);
    sync();
  }

  private async resume(confirm = false): Promise<void> {
    try {
      await this.context?.resume();
    } catch {
      // The interruption may still be active. Try again on the next input.
      return;
    }
    if (confirm) this.click();
  }

  private async load(context: AudioContext, name: string, url: string): Promise<void> {
    const response = await fetch(url);
    const buffer = await context.decodeAudioData(await response.arrayBuffer());
    if (!loops.includes(name)) {
      this.clips.set(name, buffer);
      if (name === 'click') this.click();
      return;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const volume = context.createGain();
    volume.gain.value = 0;
    source.connect(volume).connect(context.destination);
    source.start();
    this.playing.set(name, { source, volume, level: 0, rate: 1 });
  }

  /** Drop active and scheduled cues on mute or fast travel. The ambience loops keep their own mix. */
  stopShots(): void {
    for (const shot of this.shots) shot.stop();
    this.shots.clear();
  }

  click(): void {
    this.play('click', 0.21);
  }

  play(name: Cue, level = 0.32, rate = 1, delay = 0): void {
    const count = variants[name];
    let clip: string = name;
    if (count) {
      const take = ((this.takes.get(name) ?? 0) % count) + 1;
      this.takes.set(name, take);
      clip += take;
    }
    const buffer = this.clips.get(clip);
    const context = this.context;
    if (!context || !buffer || context.state !== 'running' || !this.enabled) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const volume = context.createGain();
    volume.gain.value = level;
    source.connect(volume).connect(context.destination);
    this.shots.add(source);
    source.onended = () => this.shots.delete(source);
    source.start(context.currentTime + delay);
  }

  private mix(name: string, level: number, rate?: number): void {
    const loop = this.playing.get(name);
    if (!loop) return;
    const now = loop.source.context.currentTime;
    if (level !== loop.level) {
      loop.volume.gain.setTargetAtTime(level, now, rate === undefined ? 0.18 : 0.06);
      loop.level = level;
    }
    if (rate !== undefined && rate !== loop.rate) {
      loop.source.playbackRate.setTargetAtTime(rate, now, 0.06);
      loop.rate = rate;
    }
  }

  /** Play only events crossed on this tick. A jump in the timetable mustn't replay missed stops. */
  trains(rail: Railway, running: Train[], listener: { x: number; y: number; z: number }, previousClock: number): void {
    if (!this.context || !this.enabled || document.hidden) return;
    const crossed = (time: number) => previousClock < time && time <= rail.clock;
    let inside = 0;
    let passing = 0;
    for (const { line, run, stop } of running) {
      const { track, timetable, data, consist, turns } = rail.lines[line];
      const aboard = rail.aboard?.line === line && rail.aboard.run === run.n;
      // a train that goes back stands with its doors open while it changes from one track to the other
      const last = stop === data.stops.length - 1;
      const opens = stop > 0 || data.after === undefined;
      const shuts = !(last && turns);
      const arrival = timetable.when(stop, run.n);
      const closing = timetable.departs(stop, run.n) - SHUT - SWING;
      const { station, doors, code } = data.stops[stop];
      const melody = jingles[code ?? rail.data.stations[station].code];
      // The platform loudspeaker is audible even while the train is still out of earshot.
      const approach = opens && crossed(arrival - 13);
      const warning = shuts && crossed(closing - 12);
      if (melody && !rail.aboard && (approach || warning)) {
        const place = rail.place();
        if (place?.at === 'platform' && place.line === line && place.station === station)
          this.play(approach ? 'approach' : 'closing', 0.38);
      }
      let level = 1;
      if (!aboard) {
        // Measure to the nearest car, including the ends of a long train on a bend.
        let distance = 80;
        for (let i = 0; i < consist.cars; i++) {
          const [x, z] = track.at(run.s + consist.middle(i));
          distance = Math.min(distance, Math.hypot(x - listener.x, z - listener.z));
        }
        // the floors under the street part a train from someone over it or under it: not so in Yotsuya's cutting
        const ground = Math.abs(Math.min(listener.y, 0) - Math.min(track.height(run.s) + PLATFORM, 0));
        level = (1 - smooth(10, 80, distance)) * (1 - smooth(...MUFFLED, ground));
        if (!level) continue;
        if (rail.aboard) level *= 0.18;
      }
      const speed = smooth(0, 14, run.v);
      if (aboard) inside = speed;
      else passing = Math.max(passing, level * speed);
      if (opens && crossed(arrival - 3)) this.play('brake', level * 0.2);
      if (opens && crossed(arrival + OPENS)) this.play('open', level * 0.3);
      if (melody && opens && aboard) {
        // Finish the name before the display switches from Next to Arriving.
        if (crossed(arrival - ARRIVING - 6)) this.play(`next${melody}`, 0.48);
        if (crossed(arrival - ARRIVING)) this.play(doors === -1 ? 'left' : 'right', 0.48);
        if (crossed(arrival)) this.play(`at${melody}`, 0.48);
      }
      if (melody && crossed(closing - 5) && !last) this.play(melody, level * 0.18);
      if (shuts && crossed(closing - 1)) this.play('chime', level * 0.15);
      if (shuts && crossed(closing)) this.play('close', level * 0.3);
      // At departure the timetable already points to the following stop.
      const previous = (run.next ?? data.stops.length) - 1;
      if (previous >= 0 && crossed(timetable.departs(previous, run.n))) this.play('depart', level * 0.22);
    }
    this.mix('car', inside * 0.24);
    this.mix('pass', passing * 0.22);
  }

  /** `room` is the kind of room the player is in, up on or over the street. */
  update(player: Player, room: 'store' | 'apartment' | null, inConcourse = false, night = false): void {
    const { speed, ride, hop, footfall } = player;
    const wasAirborne = this.airborne;
    const stepped = footfall !== this.foot;
    this.foot = footfall;
    this.airborne = hop > 0;
    if (!this.enabled || document.hidden) return;

    const station = player.sheet === null ? Number(inConcourse) : smooth(0, 3, -player.ground);
    this.mix('street', room ? 0.04 : 0.21 * (1 - station));
    this.mix('station', 0.19 * station);
    this.mix('dayRoom', room === 'apartment' && !night ? 0.09 : 0);
    this.mix('nightRoom', room === 'apartment' && night ? 0.06 : 0);
    this.mix('store', room === 'store' ? 0.16 : 0);
    const rolling = ride ? clamp(speed / CRUISE, 0, 1.5) : 0;
    this.mix('bike', 0.16 * Math.min(1, rolling), 0.45 + 0.55 * rolling);

    if (!ride && hop === 0) {
      if (wasAirborne) this.play('land', 0.65, 0.85);
      else if (stepped && speed > 0.5) {
        this.step = (this.step % 6) + 1;
        this.play(`step${this.step}`, 0.26 + speed * 0.023, 0.9 + speed * 0.035);
      }
    }
  }
}
