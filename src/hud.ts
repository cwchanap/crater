/** DOM heads-up display, styled after Tokyo station signage: place plate, minimap, places panel. */
import type { Places } from './places';
import { StationPlan } from './plan';
import type { TimeOfDay } from './sky';
import type { Landmark, StationData, World, WorldData } from './world';

export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`missing #${id}`);
  return found as T;
}

/** Acts as the finger lands: a second finger is sent no click while the first one holds the stick. */
export function onPress(button: HTMLElement, act: (button: HTMLElement) => void): void {
  button.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    // the browser would go on to focus what was pressed, or nothing, and take the focus from a dialog this opens
    e.preventDefault();
    act(button);
  });
  // a click with no pointer behind it is Enter or Space on the focused button
  button.addEventListener('click', (e) => {
    if (e.detail === 0) act(button);
  });
}

const MAP_METRES = 120;
/** Halls are small beside streets, so the plan below ground is drawn closer. */
const PLAN_METRES = 55;

export interface Pose {
  x: number;
  z: number;
  /** Camera heading, which is "up" on the minimap. */
  heading: number;
  /** Character heading. */
  facing: number;
  /** The sheet of the station the player is down on, or null when up in the city. */
  below: number | null;
  /** The convenience store the player is in. */
  store: number | null;
}

function segmentDistance(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

export class Hud {
  private readonly minimap = element<HTMLCanvasElement>('minimap');
  private readonly overview = element<HTMLCanvasElement>('overview');
  private readonly places = element<HTMLDialogElement>('places');
  private readonly hint = element('hint');
  private nextPlateAt = 0;
  private readonly plan: StationPlan;

  constructor(
    private readonly data: WorldData,
    private readonly map: World['minimap'],
    private readonly travel: (landmark: Landmark) => void,
    station: StationData,
    private readonly halls: Pick<Places, 'areaAt'>,
  ) {
    this.plan = new StationPlan(station.sheets);
    element('places-close').addEventListener('click', () => this.places.close());
    // game keys are ignored while the panel is open, so the key that opened it is handled here
    this.places.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyM' || e.repeat) return;
      // stop here, or the game's own handler would open the panel again
      e.stopPropagation();
      this.places.close();
    });
    this.places.addEventListener('click', (e) => {
      if (e.target === this.places) this.places.close();
    });
    element('attribution').replaceChildren(
      ...data.attribution.map((line) => {
        const p = document.createElement('p');
        p.textContent = line;
        return p;
      }),
    );
  }

  setTime(time: TimeOfDay): void {
    const next = time === 'night' ? ['昼', 'Day'] : ['夜', 'Night'];
    element('time-ja').textContent = next[0];
    element('time-en').textContent = next[1];
    element('btn-time').setAttribute('aria-label', `Switch to ${next[1].toLowerCase()}`);
  }

  dismissHint(): void {
    this.hint.classList.add('gone');
  }

  get placesOpen(): boolean {
    return this.places.open;
  }

  togglePlaces(pose: Pose): void {
    if (this.places.open) {
      this.places.close();
      return;
    }
    this.fillPlaces(pose);
    this.places.showModal();
    this.drawOverview(pose);
  }

  private fillPlaces(pose: Pose): void {
    const list = element<HTMLOListElement>('place-list');
    list.replaceChildren(
      ...this.data.landmarks.map((landmark, i) => {
        const item = document.createElement('li');
        const button = document.createElement('button');
        const metres = Math.round(Math.hypot(landmark.x - pose.x, landmark.z - pose.z));
        for (const [tag, className, text] of [
          ['b', 'number', String(i + 1)],
          ['span', 'ja', landmark.nameJa],
          ['span', 'en', landmark.name],
          ['span', 'distance', `${metres} m`],
        ]) {
          const part = document.createElement(tag);
          part.className = className;
          part.textContent = text;
          if (className === 'ja') part.lang = 'ja';
          button.append(part);
        }
        button.addEventListener('click', () => {
          this.places.close();
          this.travel(landmark);
        });
        item.append(button);
        return item;
      }),
    );
  }

  private drawOverview(pose: Pose): void {
    const { minX, maxX, minZ, maxZ } = this.data.bounds;
    const canvas = this.overview;
    canvas.width = this.map.width;
    canvas.height = this.map.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const px = (x: number): number => ((x - minX) / (maxX - minX)) * canvas.width;
    const pz = (z: number): number => ((z - minZ) / (maxZ - minZ)) * canvas.height;
    ctx.drawImage(this.map, 0, 0);
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    this.data.landmarks.forEach((landmark, i) => {
      ctx.fillStyle = '#ffd400';
      ctx.beginPath();
      ctx.arc(px(landmark.x), pz(landmark.z), 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#16181d';
      ctx.fillText(String(i + 1), px(landmark.x), pz(landmark.z) + 1);
    });
    this.arrow(ctx, px(pose.x), pz(pose.z), -pose.facing, 2.2);
  }

  private arrow(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, scale: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(6.5, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-6.5, 7);
    ctx.closePath();
    ctx.fillStyle = '#ffd400';
    ctx.strokeStyle = '#16181d';
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawMinimap(pose: Pose): void {
    const canvas = this.minimap;
    const size = canvas.clientWidth;
    if (!size) return;
    const ratio = Math.min(2, window.devicePixelRatio);
    if (canvas.width !== Math.round(size * ratio)) canvas.width = canvas.height = Math.round(size * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const radius = size / 2;
    const { minX, maxX, minZ, maxZ } = this.data.bounds;
    const perMetre = radius / (pose.below === null ? MAP_METRES : PLAN_METRES);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = '#10141d';
    ctx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.translate(radius, radius);
    ctx.rotate(pose.heading);
    if (pose.below === null) {
      ctx.drawImage(this.map, (minX - pose.x) * perMetre, (minZ - pose.z) * perMetre, (maxX - minX) * perMetre, (maxZ - minZ) * perMetre);
    } else {
      this.plan.draw(ctx, pose.below, pose.x, pose.z, perMetre);
    }
    ctx.restore();

    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);
    // convenience stores, those on the map only
    if (pose.below === null) {
      ctx.fillStyle = '#19b8b3';
      ctx.strokeStyle = '#f6f4ee';
      ctx.lineWidth = 1;
      for (const site of this.data.stores.sites) {
        const dx = (site.x - pose.x) * perMetre;
        const dz = (site.z - pose.z) * perMetre;
        if (Math.hypot(dx, dz) > radius - 6) continue;
        ctx.beginPath();
        ctx.rect(radius + dx * cos - dz * sin - 3, radius + dx * sin + dz * cos - 3, 6, 6);
        ctx.fill();
        ctx.stroke();
      }
    }

    // landmarks, held at the rim when far away
    this.data.landmarks.forEach((landmark) => {
      const dx = (landmark.x - pose.x) * perMetre;
      const dz = (landmark.z - pose.z) * perMetre;
      let x = dx * cos - dz * sin;
      let y = dx * sin + dz * cos;
      const far = Math.hypot(x, y);
      if (far > radius - 7) {
        x *= (radius - 7) / far;
        y *= (radius - 7) / far;
      }
      ctx.fillStyle = far > radius - 7 ? '#ffd40088' : '#ffd400';
      ctx.beginPath();
      ctx.arc(radius + x, radius + y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const nx = radius + sin * (radius - 10);
    const ny = radius - cos * (radius - 10);
    ctx.fillStyle = '#e8342a';
    ctx.beginPath();
    ctx.arc(nx, ny, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText('N', nx, ny + 0.5);
    this.arrow(ctx, radius, radius, pose.heading - pose.facing, 1);
  }

  private setText(id: string, text: string): void {
    const node = element(id);
    if (node.textContent !== text) node.textContent = text;
  }

  private updatePlate({ x, z, below, store }: Pose): void {
    if (below !== null) {
      const hall = this.halls.areaAt(x, z);
      this.setText('area-ja', hall?.nameJa ?? '新宿駅');
      this.setText('area-en', hall?.name ?? 'Shinjuku Station');
      this.setText('area-number', hall?.level ?? 'B1');
      element('street').hidden = true;
      return;
    }
    let area = { nameJa: '新宿', name: 'Shinjuku' };
    let index = 0;
    let best = 1;
    this.data.areas.forEach((a, i) => {
      const d = Math.hypot(x - a.x, z - a.z) / a.r;
      if (d < best) {
        best = d;
        area = a;
        index = i + 1;
      }
    });
    let street: WorldData['streets'][number] | undefined;
    let nearest = 28;
    for (const s of this.data.streets) {
      for (let i = 0; i + 3 < s.points.length; i += 2) {
        const d = segmentDistance(x, z, s.points[i], s.points[i + 1], s.points[i + 2], s.points[i + 3]);
        if (d < nearest) {
          nearest = d;
          street = s;
        }
      }
    }
    this.setText('area-ja', area.nameJa);
    this.setText('area-en', area.name);
    this.setText('area-number', String(index + 1).padStart(2, '0'));
    // in a store, its name stands where the street's would
    const site = store === null ? undefined : this.data.stores.sites[store];
    this.setText('street-ja', site?.name ?? street?.name ?? '');
    this.setText('street-en', site ? 'Convenience store' : street?.nameEn && street.nameEn !== street.name ? street.nameEn : '');
    element('street').hidden = !site && !street;
  }

  /** Redraws at once, for a caller that will screenshot rather than wait for the next frame. */
  refresh(pose: Pose): void {
    this.nextPlateAt = 0;
    this.update(0, pose);
  }

  update(now: number, pose: Pose): void {
    this.drawMinimap(pose);
    if (now >= this.nextPlateAt) {
      this.nextPlateAt = now + 250;
      this.updatePlate(pose);
    }
  }
}
