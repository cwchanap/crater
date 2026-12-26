/** The Places panel: a tab for each district, with that part of the map and its landmarks to travel to. */
import { element, make } from './dom';
import type { Pose } from './hud';
import { buildLine } from './line';
import { distanceText, drawArrow, locate, mapView } from './wayfinding';
import type { Landmark, World, WorldData } from './world';

interface Pixel {
  x: number;
  y: number;
}

const BADGE_RADIUS = 8.5;

/** Keep the arrow fixed. Look for the closest free spot for each number, in list order. */
function badges(pins: Pixel[], player: Pixel | null, width: number, height: number): Pixel[] {
  const placed: Pixel[] = [];
  function place({ x, y }: Pixel): Pixel {
    for (let radius = 0; radius <= 80; radius += 2) {
      for (let i = 0; i < (radius ? 16 : 1); i++) {
        const angle = (i * Math.PI) / 8;
        const u = x + radius * Math.sin(angle);
        const v = y - radius * Math.cos(angle);
        // Leave room for the outline and a small gap, in CSS pixels.
        if (u < 10 || v < 10 || u > width - 10 || v > height - 10) continue;
        if (player && Math.hypot(u - player.x, v - player.y) < 23) continue;
        if (placed.every((p) => Math.hypot(u - p.x, v - p.y) >= 20)) return { x: u, y: v };
      }
    }
    return { x, y };
  }
  for (const pin of pins) placed.push(place(pin));
  return placed;
}

export class PlacesPanel {
  private readonly dialog = element<HTMLDialogElement>('places');
  private readonly canvas = element<HTMLCanvasElement>('overview');
  private readonly list = element<HTMLOListElement>('place-list');
  private readonly tabs: HTMLButtonElement[];
  /** Marks the tab of the district the player is in. */
  private readonly mark = make(
    'span',
    { className: 'here' },
    make('span', { lang: 'ja', textContent: '現在地' }),
    make('small', { textContent: ' Here' }),
  );
  /** Where the player was when the panel was opened. */
  private at: Pick<Pose, 'x' | 'z' | 'facing'> = { x: 0, z: 0, facing: 0 };
  /** Numbers in `data.districts`: the one the player is in, and the one whose tab is chosen. */
  private here = 0;
  private chosen = 0;

  constructor(
    private readonly data: WorldData,
    private readonly map: World['minimap'],
    private readonly travel: (landmark: Landmark) => void,
  ) {
    const line = element('districts');
    this.tabs = buildLine(line, data.districts, 'button');
    this.tabs.forEach((tab, i) => {
      tab.type = 'button';
      tab.id = `tab-${data.districts[i].id}`;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', 'district-panel');
      tab.addEventListener('click', () => this.choose(i));
    });
    line.addEventListener('keydown', (e) => {
      const step = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const next = (this.chosen + step + this.tabs.length) % this.tabs.length;
      this.choose(next);
      this.tabs[next].focus();
    });
    // the canvas changes its shape with the screen
    new ResizeObserver(() => this.drawMap()).observe(this.canvas);
    element('places-close').addEventListener('click', () => this.close());
    // game keys are ignored while the panel is open, so the key that opened it is handled here
    this.dialog.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyM' || e.repeat) return;
      // stop here, or the game's own handler would open the panel again
      e.stopPropagation();
      this.close();
    });
    this.dialog.addEventListener('click', (e) => {
      if (e.target === this.dialog) this.close();
    });
    element('attribution').replaceChildren(...data.attribution.map((line) => make('p', { textContent: line })));
  }

  get open(): boolean {
    return this.dialog.open;
  }

  /** Opens on the district the player is in, the one the street plate names. */
  show(at: Pick<Pose, 'x' | 'z' | 'facing'>): void {
    this.at = at;
    this.here = this.data.districts.indexOf(locate(this.data, at.x, at.z).district);
    this.tabs[this.here].append(this.mark);
    this.dialog.showModal();
    this.choose(this.here);
    this.tabs[this.here].focus();
  }

  close(): void {
    this.dialog.close();
  }

  private landmarks(): Landmark[] {
    const { id } = this.data.districts[this.chosen];
    return this.data.landmarks.filter((landmark) => landmark.district === id);
  }

  private choose(index: number): void {
    this.chosen = index;
    this.tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      // the line is one stop of the Tab key, and the arrows move along it
      tab.tabIndex = i === index ? 0 : -1;
    });
    element('district-panel').setAttribute('aria-labelledby', this.tabs[index].id);
    this.list.replaceChildren(...this.landmarks().map((landmark, i) => this.item(landmark, i + 1)));
    // whichever of the two scrolls on this screen
    this.list.scrollTop = 0;
    this.dialog.querySelector('.sheet')?.scrollTo(0, 0);
    this.canvas.setAttribute('aria-label', `Map of ${this.data.districts[index].name}`);
    this.drawMap();
  }

  private item(landmark: Landmark, number: number): HTMLLIElement {
    const metres = Math.hypot(landmark.x - this.at.x, landmark.z - this.at.z);
    const button = make(
      'button',
      { type: 'button' },
      make('b', { className: 'number', textContent: String(number) }),
      make('span', { className: 'ja', lang: 'ja', textContent: landmark.nameJa }),
      make('span', { className: 'en', textContent: landmark.name }),
      make('span', { className: 'distance', textContent: distanceText(metres) }),
    );
    button.addEventListener('click', () => {
      this.close();
      this.travel(landmark);
    });
    return make('li', {}, button);
  }

  /** The part of the minimap's picture that holds the chosen district's landmarks, and the player if there. */
  private drawMap(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const ctx = this.canvas.getContext('2d');
    if (!ctx || !width || !height) return;
    const ratio = window.devicePixelRatio;
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    ctx.scale(ratio, ratio);

    const landmarks = this.landmarks();
    const here = this.chosen === this.here;
    const view = mapView(here ? [...landmarks, this.at] : landmarks, width, height, this.data.bounds);
    const px = (x: number): number => width / 2 + (x - view.x) * view.scale;
    const pz = (z: number): number => height / 2 + (z - view.z) * view.scale;
    const { minX, maxX, minZ, maxZ } = this.data.bounds;
    ctx.drawImage(this.map, px(minX), pz(minZ), (maxX - minX) * view.scale, (maxZ - minZ) * view.scale);

    const pins = landmarks.map(({ x, z }) => ({ x: px(x), y: pz(z) }));
    const player = here ? { x: px(this.at.x), y: pz(this.at.z) } : null;
    const numbers = badges(pins, player, width, height);
    // Draw the links first so they never cross a number.
    ctx.strokeStyle = '#ffd400';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    numbers.forEach(({ x, y }, i) => {
      const pin = pins[i];
      if (Math.hypot(pin.x - x, pin.y - y) <= BADGE_RADIUS) return;
      ctx.moveTo(pin.x, pin.y);
      ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#16181d';
    numbers.forEach(({ x, y }, i) => {
      ctx.fillStyle = '#ffd400';
      ctx.beginPath();
      ctx.arc(x, y, BADGE_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#16181d';
      ctx.fillText(String(i + 1), x, y + 0.5);
    });
    // white, to stand out from the pins
    if (player) drawArrow(ctx, player.x, player.y, -this.at.facing, 1.1, '#fff');
  }
}
