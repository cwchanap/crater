/** The pictures of the games: pieces 40 by 40, covers 160 by 104. */

/** The foods of Bento Box, on a dark tray. */
export const FOOD = {
  onigiri:
    '<path d="M20 4.5c2.2 0 3.7 1.3 5 3.5l9.5 17.5c2.3 4.5.3 8.5-4.5 8.5H10c-4.8 0-6.8-4-4.5-8.5L15 8c1.3-2.2 2.8-3.5 5-3.5z" fill="#fbfaf3"/><path d="M13.5 21.5h13V34h-13z" fill="#22302a"/><path d="M15 9.5c-3 5-5.5 9.8-7.3 14" fill="none" stroke="#dcd9c8" stroke-width="1.6" stroke-linecap="round"/>',
  // tamagoyaki
  egg: '<rect x="4" y="9" width="32" height="22" rx="6" fill="#ffd23f"/><path d="M4 25h32a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#e8a81c"/><path d="M29 15.5c0-1.5-1.5-2.5-3.5-2.5h-11C12 13 10.5 15 10.5 17.2s1.7 4.3 4.2 4.3h9.5c1.7 0 2.8-1 2.8-2.3 0-1.2-1-2.1-2.5-2.1h-8" fill="none" stroke="#c98410" stroke-width="2" stroke-linecap="round"/>',
  // umeboshi
  plum: '<circle cx="20" cy="21" r="14.5" fill="#d9304f"/><path d="M8.5 30a14.5 14.5 0 0 0 24-1.5A20 20 0 0 1 8.5 30z" fill="#a81c3b"/><path d="M20 9c-3 3.5-3.5 8-1.5 12M27 12.5c-2.5 2.5-3.5 5-3 8M13 13.5c-.5 2.5 0 5 1.5 7" fill="none" stroke="#a81c3b" stroke-width="1.8" stroke-linecap="round"/><ellipse cx="13" cy="17" rx="2" ry="3" transform="rotate(30 13 17)" fill="#ff8fa0"/>',
  // edamame
  beans:
    '<path d="M4.5 30.5C3.5 19 12 6 32 5.5c3 0 4 1.5 3 3.5-2 14-12 25.5-27 25-2.3 0-3.3-1.5-3.5-3.5z" fill="#6fb52c"/><path d="M4.5 30.5c.2 2 1.2 3.5 3.5 3.5 15 .5 25-11 27-25-4 11-14 20.5-30.5 21.5z" fill="#4b8a18"/><circle cx="12.5" cy="25" r="4" fill="#a9dc62"/><circle cx="19.5" cy="18.5" r="4.3" fill="#a9dc62"/><circle cx="27" cy="12.5" r="3.8" fill="#a9dc62"/>',
  // fried shrimp
  shrimp:
    '<path d="M6 31C3 21 9 9 20 7.5c6-.8 10 2.5 9.5 6.5-.5 3.5-4 4.5-7 5-4.5.7-6.5 4-6 9 .3 3.5-1 6-4.5 6-3 0-5-1-6-3z" fill="#e9832b"/><path d="M27.5 9.5 37 4c.5 3-.5 5-2.5 6.5 2.5.5 3.5 2.5 3 5L28 14.5z" fill="#e03a22"/><path d="M9.5 18l6 3M13 11.5l4.5 5.5M21 8l1 6M7 26l7 .5" stroke="#ffc074" stroke-width="2" stroke-linecap="round" fill="none"/>',
  aubergine:
    '<path d="M27 11c5 3.5 5.5 11 1 16.5-5 6-14 8.5-20 4.5-3-2-3-5.5 0-7.5 5-3 6-5 8-9.5 2-4.5 7-6.5 11-4z" fill="#7a4fc0"/><path d="M8.5 32.3C14.5 35.5 23 33 28 27.5c2.6-3.2 3.4-7 2.7-10.3C28 25 19 31.5 8.5 32.3z" fill="#54329a"/><path d="M34 4.5 30.5 9c2 1.5 2.5 4 1.5 7-3-.5-4-2-5-4-2 1-4.5.5-6.5-1 2-3 4.5-4 7-4L31 3z" fill="#5da335"/><path d="M19.5 18c-1 3-2.5 5-5 7" stroke="#b08ce8" stroke-width="2.2" stroke-linecap="round" fill="none"/>',
};

type Throw = readonly [vx: number, vy: number, fall?: number];
const ring = (count: number, speed: number, turn = 0): Throw[] =>
  Array.from({ length: count }, (_, i) => {
    const a = ((i + turn) / count) * Math.PI * 2;
    return [Math.cos(a) * speed, Math.sin(a) * speed];
  });
const spokes = (count: number, from: number, to: number, turn = 0): string =>
  ring(count, 1, turn)
    .map(([x, y]) => `M${(20 + x * from).toFixed(1)} ${(20 + y * from).toFixed(1)}L${(20 + x * to).toFixed(1)} ${(20 + y * to).toFixed(1)}`)
    .join('');
const dots = (count: number, at: number, r: number, turn = 0): string =>
  ring(count, at, turn)
    .map(([x, y]) => `<circle cx="${(20 + x).toFixed(1)}" cy="${(20 + y).toFixed(1)}" r="${r}"/>`)
    .join('');
const star = Array.from({ length: 10 }, (_, i) => {
  const [a, r] = [(i / 10) * Math.PI * 2 - Math.PI / 2, i % 2 ? 5.4 : 13];
  return [Math.cos(a) * r, Math.sin(a) * r] as const;
});
const starThrows: Throw[] = star.flatMap(([x, y], i) => {
  const [u, v] = star[(i + 1) % 10];
  return [0, 0.33, 0.66].map((t): Throw => [(x + (u - x) * t) / 3.6, (y + (v - y) * t) / 3.6]);
});
const shell = (colour: string, mark: string): string =>
  `<circle cx="20" cy="20" r="18" fill="#141a3a"/><circle cx="20" cy="20" r="17" fill="${colour}" fill-opacity="0.2" stroke="${colour}" stroke-width="1.8"/><g fill="none" stroke="${colour}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${mark}</g>`;
const filled = (colour: string, mark: string): string => `<g fill="${colour}" stroke="none">${mark}</g>`;

/** The shells of Fireworks: how each looks on the board, and how it opens in the sky. */
export const SHELLS: readonly { colour: string; art: string; throws: Throw[] }[] = [
  { colour: '#ffcf4d', art: shell('#ffcf4d', `<path d="${spokes(12, 4, 13)}"/>`), throws: [...ring(26, 3.4), ...ring(18, 2)] },
  {
    colour: '#7ee06a',
    art: shell('#7ee06a', '<path d="M20 11v17M20 11c-5-1-8 3-8.5 11M20 11c5-1 8 3 8.5 11M20 11c-3 1-4 6-4 15M20 11c3 1 4 6 4 15"/>'),
    throws: Array.from({ length: 24 }, (_, i): Throw => [((i % 12) - 5.5) * 0.5, -2.4 - (i % 5) * 0.3, 0.00042]),
  },
  {
    colour: '#ff7fb0',
    art: shell('#ff7fb0', filled('#ff7fb0', dots(8, 11, 2.7) + dots(4, 4.6, 2.5, 0.5))),
    throws: [...ring(16, 3.2), ...ring(16, 2.9, 0.5), ...ring(10, 1.5)],
  },
  {
    colour: '#6fb7ff',
    art: shell(
      '#6fb7ff',
      filled('#6fb7ff', `<path d="M${star.map(([x, y]) => `${(20 + x).toFixed(1)} ${(20 + y).toFixed(1)}`).join('L')}z"/>`),
    ),
    throws: starThrows,
  },
  {
    colour: '#c79bff',
    art: shell('#c79bff', `<circle cx="20" cy="20" r="11"/>${filled('#c79bff', '<circle cx="20" cy="20" r="4"/>')}`),
    throws: [...ring(34, 3.3), ...ring(8, 0.7)],
  },
  {
    colour: '#ff8a4a',
    art: shell('#ff8a4a', '<path d="M20 20c-1-6 2-10 8-9M20 20c6-1 10 2 9 8M20 20c1 6-2 10-8 9M20 20c-6 1-10-2-9-8"/>'),
    throws: Array.from({ length: 32 }, (_, i): Throw => {
      const a = ((i % 4) / 4) * Math.PI * 2 + (i >> 2) * 0.2;
      return [Math.cos(a) * (1 + (i >> 2) * 0.36), Math.sin(a) * (1 + (i >> 2) * 0.36)];
    }),
  },
];

/** Roofs along the far bank, as parts of the width and height. */
const ROOFS = [
  [0, 0.1],
  [0.06, 0.16],
  [0.13, 0.11],
  [0.19, 0.2],
  [0.25, 0.13],
  [0.33, 0.17],
  [0.4, 0.09],
  [0.52, 0.14],
  [0.58, 0.22],
  [0.65, 0.12],
  [0.72, 0.18],
  [0.8, 0.1],
  [0.86, 0.15],
  [0.94, 0.2],
  [1, 0],
];
function roofs(g: CanvasRenderingContext2D, w: number, base: number, tall: number, colour: string): void {
  g.fillStyle = colour;
  ROOFS.slice(0, -1).forEach(([x, up], i) => g.fillRect(x * w, base - up * tall, (ROOFS[i + 1][0] - x) * w + 1, up * tall));
}
/** A lattice tower on its feet at `x`. */
function tower(g: CanvasRenderingContext2D, x: number, base: number, tall: number, colour: string): void {
  g.fillStyle = colour;
  g.beginPath();
  g.moveTo(x - tall * 0.2, base);
  g.quadraticCurveTo(x - tall * 0.04, base - tall * 0.4, x - 1, base - tall);
  g.lineTo(x + 1, base - tall);
  g.quadraticCurveTo(x + tall * 0.04, base - tall * 0.4, x + tall * 0.2, base);
  g.fill();
  g.fillRect(x - tall * 0.085, base - tall * 0.42, tall * 0.17, tall * 0.055);
}

export function skyline(g: CanvasRenderingContext2D, w: number, h: number): void {
  // the far bank is right over the board, or lower with the board beside it
  const beside = w > h * 1.2;
  const base = beside ? h * 0.8 : h - Math.min(h * 0.74, w - 16) - 34;
  const sky = g.createLinearGradient(0, 0, 0, base);
  sky.addColorStop(0, '#0a0f2c');
  sky.addColorStop(1, '#43408c');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  roofs(g, w, base, Math.min(190, h * 0.45), '#0b1030');
  tower(g, w * (beside ? 0.12 : 0.46), base, Math.min(110, base * 0.68), '#0b1030');
  g.fillStyle = '#ffe9a0';
  for (let i = 0; i < 46; i++) g.fillRect(((i * 97) % 100) * 0.01 * w, base - 3 - ((i * 53) % 13), 2, 2);
  g.fillStyle = '#111a4a';
  g.fillRect(0, base, w, h - base);
}

export function dusk(g: CanvasRenderingContext2D, w: number, h: number): void {
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#5d6fa8');
  sky.addColorStop(0.55, '#e9a077');
  sky.addColorStop(1, '#f7cf8e');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  roofs(g, w, h, h * 1.5, '#a5637a');
  roofs(g, w * 1.3, h, h * 0.8, '#6e4468');
}

const cover = (inside: string): string =>
  `<svg viewBox="0 0 160 104" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${inside}</svg>`;
const at = (x: number, y: number, scale: number, inside: string, turn = 0): string =>
  `<g transform="translate(${x} ${y}) scale(${scale}) rotate(${turn} 20 20)">${inside}</g>`;

export const bentoCover = cover(
  `<path d="M0 0h160v104H0z" fill="#2d4a7c"/><g fill="#f6f4ee" fill-opacity=".85">${Array.from({ length: 40 }, (_, i) => `<circle cx="${(i % 8) * 21 + (Math.floor(i / 8) % 2) * 10 + 4}" cy="${Math.floor(i / 8) * 24 + 5}" r="1.8"/>`).join('')}</g><rect x="16" y="13" width="128" height="78" rx="12" fill="#a8321f"/><rect x="21" y="18" width="118" height="68" rx="8" fill="#241514"/><path d="M83 18v68M83 52h56" stroke="#a8321f" stroke-width="4"/>${at(22, 21, 0.85, FOOD.onigiri, -8)}${at(47, 45, 0.9, FOOD.onigiri, 10)}${at(88, 18, 0.78, FOOD.shrimp)}${at(112, 21, 0.62, FOOD.plum)}${at(86, 54, 0.75, FOOD.egg)}${at(110, 54, 0.72, FOOD.beans)}`,
);
const spray = (x: number, y: number, r: number, count: number, colour: string, dash = ''): string =>
  `<g transform="translate(${x} ${y})" stroke="${colour}" stroke-width="2" stroke-linecap="round" ${dash}><path d="${ring(count, 1)
    .map(([a, b]) => `M${(a * r * 0.35).toFixed(1)} ${(b * r * 0.35).toFixed(1)}L${(a * r).toFixed(1)} ${(b * r).toFixed(1)}`)
    .join('')}"/></g>`;
export const fireworksCover = cover(
  `<path d="M0 0h160v104H0z" fill="#161d52"/>${spray(52, 38, 32, 18, '#ffcf4d')}${spray(52, 38, 15, 12, '#fff3cf')}${spray(116, 30, 23, 14, '#ff7fb0')}${spray(104, 62, 13, 10, '#6fb7ff')}<path d="M0 84h12V72h12v8h14V68h13v12h16v-9h12v6h10l7-29 7 29h11V69h15v9h12V70h13v34H0z" fill="#0a0e2b"/><path d="M0 92h160v12H0z" fill="#26306e"/><path d="M38 96h26M108 95h18M46 100h12" stroke="#ffcf4d" stroke-width="1.5" stroke-linecap="round" opacity=".8"/>`,
);
const car = (x: number, y: number, turn: number, front = false): string =>
  `<g transform="translate(${x} ${y}) rotate(${turn})"><rect x="-13" y="-9" width="26" height="18" rx="${front ? 6 : 3}" fill="#f7f7f2"/><path d="M-12-8.5h24v4.5h-24zM-12 4h24v4.5h-24z" fill="#7db800"/>${front ? '<rect x="6" y="-6" width="5" height="12" rx="2" fill="#16181d"/>' : '<path d="M-6-2.5H5v5H-6z" fill="#aab0ae"/>'}</g>`;
export const trainCover = cover(
  `<path d="M0 0h160v104H0z" fill="#e6e3d3"/><g fill="#d6d2bd">${[0, 1, 2, 3, 4, 5, 6].flatMap((x) => [0, 1, 2, 3, 4].map((y) => `<rect x="${x * 26 - 8}" y="${y * 26 - 13}" width="22" height="22" rx="3"${(x * 3 + y) % 5 ? '' : ' fill="#bfd996"'}/>`)).join('')}</g><path d="M-6 80h76a14 14 0 0 0 14-14V42a14 14 0 0 1 14-14h20" fill="none" stroke="#3a3f38" stroke-width="7"/>${car(4, 80, 0)}${car(32, 80, 0)}${car(60, 79, -6)}${car(82, 64, -76)}${car(85, 38, -72)}${car(108, 28, 0, true)}<rect x="130" y="16" width="24" height="24" rx="4" fill="#ffd400"/><circle cx="142" cy="23" r="4" fill="#16181d"/><rect x="136.5" y="28" width="11" height="9" rx="3.5" fill="#16181d"/><rect x="108" y="56" width="20" height="30" rx="3" fill="#6b7285"/><rect x="108" y="56" width="20" height="8" rx="3" fill="#9aa2b5"/><path d="M112 68h4v5h-4zM120 68h4v5h-4zM112 77h4v5h-4zM120 77h4v5h-4z" fill="#ffe9a0"/>`,
);
const rooms = (x: number, y: number, colour: string, cells: readonly (readonly [number, number])[], lit = false): string =>
  `<g transform="translate(${x} ${y})">${cells.map(([i, j]) => `<path d="M${i * 16} ${j * 16}h16.3v16.3h-16.3z" fill="${colour}"/><path d="M${i * 16 + 4} ${j * 16 + 4}h8v8h-8z" fill="${lit ? '#fff0a8' : '#2b3350'}"/>`).join('')}</g>`;
export const highRiseCover = cover(
  `<defs><linearGradient id="dusk" x2="0" y2="1"><stop stop-color="#5d6fa8"/><stop offset=".6" stop-color="#e9a077"/><stop offset="1" stop-color="#f7cf8e"/></linearGradient></defs><path d="M0 0h160v104H0z" fill="url(#dusk)"/><path d="M0 74h20V56h18v14h12v34H0zM116 104V62h16V48h14v18h14v38z" fill="#a5637a"/><path d="M12 9h134v5H12zM20 9V4h4v5zM132 14h5v90h-5z" fill="#f0b429"/><path d="M85 14v9l-9 6M85 23l9 6" stroke="#f6f4ee" stroke-width="1.5" fill="none"/>${rooms(
    69,
    29,
    '#8a5f86',
    [
      [0, 0],
      [1, 0],
      [0, 1],
    ],
    true,
  )}${rooms(
    45,
    88,
    '#5f8fc0',
    [
      [0, 0],
      [1, 0],
    ],
    true,
  )}${rooms(
    77,
    88,
    '#c4573a',
    [
      [0, 0],
      [1, 0],
    ],
    true,
  )}${rooms(45, 72, '#4c8f8a', [[0, 0]])}${rooms(93, 72, '#e0a63c', [[0, 0]])}`,
);
const ticket = (x: number, y: number, turn: number, worth: string, band: string, scale = 1): string =>
  `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${scale})"><path d="M-25-17h50v11a6 6 0 0 0 0 12v11h-50V6a6 6 0 0 0 0-12z" fill="#fbf8ea"/><path d="M-25-17h50v7h-50z" fill="${band}"/><text x="0" y="11" text-anchor="middle" font-family="Helvetica Neue,Helvetica,Arial,sans-serif" font-weight="700" font-size="19" fill="#16181d">${worth}</text></g>`;
export const ticketsCover = cover(
  `<path d="M0 0h160v104H0z" fill="#0f6b6a"/><path d="M0 70 160 30v74H0z" fill="#0a5453"/>${ticket(44, 40, -14, '32', '#2f7fd0')}${ticket(66, 64, 4, '32', '#2f7fd0')}${ticket(112, 50, 9, '64', '#d9304f', 1.45)}`,
);
export const numbersCover = cover(
  `<path d="M0 0h160v104H0z" fill="#5a4a86"/><g transform="translate(34 6) rotate(-5 46 46)"><path d="M0 0h93v93H0z" fill="#fbf8ea"/><path d="M31 31h31v31H31z" fill="#ffe27a"/><path d="M31 0v93M62 0v93M0 31h93M0 62h93" stroke="#16181d" stroke-width="2.5"/><g font-family="Helvetica Neue,Helvetica,Arial,sans-serif" font-weight="700" font-size="23" text-anchor="middle" fill="#16181d"><text x="15.5" y="24">5</text><text x="77.5" y="24">9</text><text x="46.5" y="55" fill="#5a4a86">8</text><text x="15.5" y="86">3</text><text x="46.5" y="86">7</text><text x="77.5" y="55">1</text></g></g><path d="M121 78l22-34 9 6-22 34-10 5z" fill="#e0a63c"/><path d="M121 78l9 6-10 5z" fill="#fbf8ea"/><path d="M143 44l4-6 9 6-4 6z" fill="#d9304f"/>`,
);
