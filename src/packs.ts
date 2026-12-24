/** Draws a product as a small flat picture, from its shape and two colours, for the shop screens. */
import type { Good, PackShape } from './goods';

/** Each stands on the bottom of a 48 x 48 box. `a` and `b` are the product's two colours. */
const SHAPES: Record<PackShape, (a: string, b: string) => string> = {
  onigiri: (a, b) =>
    `<path d="M24 7q4 0 6 4l13 24q3 7-4 9H9q-7-2-4-9l13-24q2-4 6-4z" fill="${a}"/><path d="M17 28h14v16H17z" fill="#1d2620"/><circle cx="24" cy="19" r="4" fill="${b}"/>`,
  tray: (a, b) =>
    `<path d="M3 24h42l-4 20H7z" fill="${a}"/><path d="M7 20h16v11H7z" fill="#f7f4ea"/><circle cx="15" cy="25" r="2" fill="#c8344e"/><path d="M25 19q8-5 16 0v12H25z" fill="${b}"/><path d="M3 24l1-5h40l1 5z" fill="#fff" opacity=".28"/>`,
  bread: (a, b) =>
    `<path d="M7 44V25L30 9q4-2 6 2l5 33z" fill="${a}"/><path d="M12 44V28L33 13l2 6-17 12v13z" fill="${b}"/><path d="M20 44V33l15-10 1 6-10 7v8z" fill="${a}"/>`,
  bun: (a, b) =>
    `<path d="M4 42q-2-22 20-23 22 1 20 23-1 2-4 2H8q-3 0-4-2z" fill="${a}"/><path d="M24 19q-4 5-9 7m9-7q0 6-1 9m1-9q4 5 9 7" fill="none" stroke="${b}" stroke-width="2"/>`,
  bottle: (a, b) =>
    `<path d="M20 3h8v6q0 3 3 6 3 4 3 8v18q0 3-3 3H17q-3 0-3-3V23q0-4 3-8 3-3 3-6z" fill="${a}"/><path d="M19 2h10v5H19z" fill="${b}"/><path d="M14 22h20v13H14z" fill="${b}"/><path d="M17 26h14v2H17zm0 4h9v2h-9z" fill="${a}"/>`,
  can: (a, b) =>
    `<path d="M14 12h20v29q0 3-3 3H17q-3 0-3-3z" fill="${a}"/><path d="M16 8h16l2 4H14z" fill="#c9ccd1"/><path d="M14 20h20v11H14z" fill="${b}"/>`,
  carton: (a, b) =>
    `<path d="M13 17h22v27H13z" fill="${a}"/><path d="M13 17l4-8h14l4 8z" fill="${b}"/><path d="M17 5h14v4H17z" fill="${a}"/><path d="M13 27h22v9H13z" fill="${b}"/>`,
  bag: (a, b) =>
    `<path d="M10 7l3-2 3 2 3-2 3 2 3-2 3 2 3-2 3 2 3-2 1 2-2 17 2 19-2 1H12l-2-1 2-19z" fill="${a}"/><path d="M14 18h20v13H14z" fill="${b}"/>`,
  bar: (a, b) =>
    `<path d="M5 27h38v17H5z" fill="${a}"/><path d="M5 27h12v17H5z" fill="${b}"/><path d="M21 33h17v2H21zm0 4h11v2H21z" fill="${b}"/>`,
  cup: (a, b) =>
    `<path d="M10 16h28l-4 28H14z" fill="${a}"/><path d="M8 12h32v5H8z" fill="${b}"/><path d="M11.500 24h25l-1.500 9H13z" fill="${b}"/>`,
  book: (a, b) =>
    `<path d="M10 6h29v38H10z" fill="${a}"/><path d="M10 6h3v38h-3z" fill="#0003"/><path d="M16 10h20v7H16z" fill="${b}"/><path d="M16 21h20v14H16z" fill="${b}" opacity=".45"/><path d="M16 38h12v2H16z" fill="${b}"/>`,
  skewer: (a, b) => `<path d="M23 3h2v41h-2z" fill="${b}"/><path d="M17 7h14v9H17zm0 11h14v9H17zm0 11h14v8H17z" fill="${a}"/>`,
};

export function packSvg({ pack, colors }: Pick<Good, 'pack' | 'colors'>): string {
  return `<svg viewBox="0 0 48 48" aria-hidden="true">${SHAPES[pack](...colors)}</svg>`;
}
