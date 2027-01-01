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
  popcorn: (a, b) =>
    `<path d="M11 18h26l-3 26H14z" fill="${a}"/><path d="M17 18h4l1 26h-4zm9 0h4l-1 26h-4z" fill="#fff"/><g fill="${b}"><circle cx="14" cy="15" r="5"/><circle cx="22" cy="11" r="6"/><circle cx="31" cy="12" r="5.500"/><circle cx="35" cy="17" r="4"/><circle cx="25" cy="17" r="5"/></g>`,
  pyjamas: (a, b) =>
    `<path d="M18 9l-3-6 7 3zm12 0l3-6-7 3z" fill="${a}"/><path d="M15 14l9-9 9 9 9 7-5 7-3-2v18h-8v-6h-4v6h-8V26l-3 2-5-7z" fill="${a}"/><circle cx="24" cy="12" r="5" fill="${b}"/><ellipse cx="24" cy="28" rx="6" ry="8" fill="${b}"/>`,
  glasses: (a, b) =>
    `<path d="M13 16l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z" fill="${a}"/><path d="M35 16l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z" fill="${a}"/><circle cx="13" cy="29" r="4.500" fill="${b}"/><circle cx="35" cy="29" r="4.500" fill="${b}"/><path d="M20 27h8" stroke="${a}" stroke-width="3"/>`,
  popper: (a, b) =>
    `<path d="M7 44l9-23 14 14z" fill="${a}"/><path d="M13 29l8 9-5 2-5-6z" fill="${b}"/><path d="M22 20q4-6 1-14M29 26q6-9 13-8M31 33q7-3 12 3" fill="none" stroke="${b}" stroke-width="2.500"/><path d="M30 8h4v4h-4zm8 3h4v4h-4zm-6 8h3v3h-3zm10 6h3v3h-3z" fill="${a}"/>`,
  slippers: (a, b) =>
    `<path d="M4 38q-1-24 9-27 9 3 8 27-1 6-9 6t-8-6zM27 38q-1-24 8-27 10 3 9 27-1 6-9 6t-8-6z" fill="${b}"/><path d="M4 28q0-15 9-18 8 3 8 18-8 5-17 0zM27 28q0-15 8-18 9 3 9 18-8 5-17 0z" fill="${a}"/>`,
  socks: (a, b) =>
    `<path d="M17 5h12v22q0 5-5 9l-8 7q-5 3-8-1t1-8l8-8z" fill="${a}"/><path d="M17 5h12v6H17zm0 10h12v4H17z" fill="${b}"/><path d="M9 34l7 9q-5 3-8-1t1-8z" fill="${b}"/>`,
  suitcase: (a, b) =>
    `<path d="M17 13V5h14v8" fill="none" stroke="#6b7278" stroke-width="3"/><path d="M12 13h24q3 0 3 3v22q0 3-3 3H12q-3 0-3-3V16q0-3 3-3z" fill="${a}"/><path d="M15 17v20m6-20v20m6-20v20m6-20v20" stroke="${b}" stroke-width="2"/><circle cx="14" cy="42" r="2.500" fill="#22252b"/><circle cx="34" cy="42" r="2.500" fill="#22252b"/>`,
  pillow: (a, b) =>
    `<path d="M13 41Q3 33 6 21 10 7 24 7t18 14q3 12-7 20-6 3-8-2-1-4 3-8 3-10-6-10t-6 10q4 4 3 8-2 5-8 2z" fill="${a}"/><path d="M12 22q3-10 12-10t12 10" fill="none" stroke="${b}" stroke-width="3"/>`,
  tote: (a, b) =>
    `<path d="M16 20V12q0-7 8-7t8 7v8" fill="none" stroke="${b}" stroke-width="3"/><path d="M8 17h32l3 27H5z" fill="${a}"/><path d="M15 27h18v9H15z" fill="${b}"/>`,
  umbrella: (a, b) =>
    `<path d="M24 24v15q0 4 4 4t4-4" fill="none" stroke="${b}" stroke-width="3"/><path d="M3 26Q5 7 24 6q19 1 21 20-5-5-10 0-6-5-11 0-6-5-11 0-5-5-10 0z" fill="${a}"/><path d="M24 6q-9 7-11 20m11-20q9 7 11 20" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.500"/>`,
  mask: (a, b) =>
    `<path d="M8 6h32v36q0 2-2 2H10q-2 0-2-2z" fill="${a}"/><path d="M12 10h24v5H12z" fill="${b}"/><ellipse cx="24" cy="30" rx="9" ry="11" fill="${b}"/><path d="M18 27h4m4 0h4m-8 9h4" stroke="${a}" stroke-width="2"/>`,
  stick: (a, b) =>
    `<path d="M19 18V9q0-3 10-5v14z" fill="${b}"/><path d="M17 18h14v26H17z" fill="${a}"/><path d="M17 23h14v4H17z" fill="${b}"/>`,
  polish: (a, b) =>
    `<path d="M19 4h10l1 18H18z" fill="${b}"/><path d="M14 24q0-3 3-3h14q3 0 3 3v17q0 3-3 3H17q-3 0-3-3z" fill="${a}"/><path d="M17 26h4v13h-4z" fill="#fff" opacity=".35"/>`,
  tube: (a, b) =>
    `<path d="M12 5h24l-4 29H16z" fill="${a}"/><path d="M16 34h16v10H16z" fill="${b}"/><circle cx="24" cy="18" r="6" fill="${b}"/>`,
  battery: (a, b) =>
    `<path d="M16 4h16q4 0 4 4v32q0 4-4 4H16q-4 0-4-4V8q0-4 4-4z" fill="${a}"/><path d="M16 9h16v10H16z" fill="${b}"/><path d="M26 23l-8 11h5l-1 7 8-10h-5z" fill="#ffd400"/>`,
  earphones: (a, b) =>
    `<path d="M5 28q0-4 4-4h30q4 0 4 4v10q0 6-6 6H11q-6 0-6-6z" fill="${b}"/><path d="M12 7q7-3 8 4 0 4-3 5v13h-5zM36 7q-7-3-8 4 0 4 3 5v13h5z" fill="${a}"/><path d="M5 30h38" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>`,
  cable: (a, b) =>
    `<circle cx="24" cy="27" r="14" fill="none" stroke="${a}" stroke-width="7"/><circle cx="24" cy="27" r="14" fill="none" stroke="${b}" stroke-width="1"/><path d="M34 5h7v12h-7zM7 5h7v12H7z" fill="${b}"/><path d="M36 2h3v4h-3zM9 2h3v4H9z" fill="#c9ccd1"/>`,
  box: (a, b) =>
    `<path d="M7 16l6-6h28l-5 6z" fill="${b}"/><path d="M7 16h29v28H7z" fill="${a}"/><path d="M36 16l5-6v28l-5 6z" fill="${a}"/><path d="M36 16l5-6v28l-5 6z" fill="#0003"/><path d="M11 22h21v12H11z" fill="${b}"/>`,
  basket: (a, b) =>
    `<path d="M4 17h40v5H4z" fill="${b}"/><path d="M6 21h36l-4 23H10z" fill="${a}"/><path d="M14 26h3v13h-2zm7 0h3v13h-3zm7 0h3v13h-3zm7 0h3l-2 13h-2z" fill="${b}"/>`,
  hanger: (a, b) =>
    `<path d="M24 19v-4q5-2 5-6 0-5-5-5t-5 4" fill="none" stroke="${b}" stroke-width="2.500"/><path d="M24 20l19 16q1 5-4 5H9q-5 0-4-5z" fill="none" stroke="${a}" stroke-width="5"/>`,
  bowl: (a, b) =>
    `<ellipse cx="24" cy="20" rx="20" ry="7" fill="${b}"/><path d="M4 20q1 18 13 21v3h14v-3q12-3 13-21-20 11-40 0z" fill="${a}"/><path d="M9 29q15 7 30 0" fill="none" stroke="${b}" stroke-width="2"/>`,
  mug: (a, b) =>
    `<path d="M34 18h5q6 0 6 8t-9 9" fill="none" stroke="${a}" stroke-width="4"/><path d="M6 11h30v28q0 5-5 5H11q-5 0-5-5z" fill="${a}"/><path d="M6 20h30v9H6z" fill="${b}"/>`,
  plate: (a, b) =>
    `<ellipse cx="24" cy="30" rx="22" ry="13" fill="${b}"/><ellipse cx="24" cy="28" rx="22" ry="13" fill="${a}"/><ellipse cx="24" cy="28" rx="13" ry="7" fill="none" stroke="${b}" stroke-width="1.500"/><path d="M8 26q4-8 14-9" stroke="${b}" stroke-width="2.500" fill="none"/>`,
  chopsticks: (a, b) =>
    `<path d="M15 4h5l-4 40h-2zM28 4h5l1 40h-2z" fill="${a}"/><path d="M15 8h4.600l-.4 4h-4.500zM28 8h5l.1 4h-4.700z" fill="${b}"/><path d="M9 24h30v7H9z" fill="${b}"/>`,
  pens: (a, b) =>
    `<path d="M8 14h8v30H8z" fill="${a}"/><path d="M20 14h8v30h-8z" fill="${b}"/><path d="M32 14h8v30h-8z" fill="#3f9a56"/><path d="M10 14l2-9 2 9zm12 0l2-9 2 9zm12 0l2-9 2 9z" fill="#22252b"/><path d="M8 20h8v3H8zm12 0h8v3h-8zm12 0h8v3h-8z" fill="#fff" opacity=".6"/>`,
  tape: (a, b) =>
    `<path d="M24 44h19v-6H31z" fill="${a}"/><circle cx="23" cy="26" r="18" fill="${a}"/><circle cx="23" cy="26" r="10" fill="${b}"/><circle cx="23" cy="26" r="7" fill="#fffdf6"/><circle cx="23" cy="26" r="14" fill="none" stroke="${b}" stroke-width="1.500" stroke-dasharray="3 4"/>`,
  origami: (a, b) =>
    `<path d="M4 22l20 4-9 14z" fill="${b}"/><path d="M24 26L15 6l17 14z" fill="${a}"/><path d="M24 26l20-14-7 20z" fill="${b}"/><path d="M15 40l9-14 13 6-11 12z" fill="${a}"/><path d="M4 22l-1-7 9 9z" fill="${a}"/>`,
  sponge: (a, b) =>
    `<path d="M5 17h38v17H5z" fill="${a}"/><path d="M5 34h38v7q0 3-3 3H8q-3 0-3-3z" fill="${b}"/><path d="M11 21h4v3h-4zm10 5h5v3h-5zm11-4h4v3h-4zm-16 6h3v3h-3z" fill="#0002"/>`,
  peg: (a, b) =>
    `<path d="M10 4h6l4 16-3 24H9l3-22z" fill="${a}"/><path d="M22 4h-5l-2 16 4 24h7l-4-22z" fill="${a}"/><path d="M10 19h12v5H10z" fill="#c9ccd1"/><path d="M30 12h5l3 13-2 19h-7l2-18z" fill="${b}"/><path d="M42 12h-5l-2 13 3 19h6l-3-18z" fill="${b}"/><path d="M30 24h11v4H30z" fill="#c9ccd1"/>`,
  cloth: (a, b) =>
    `<path d="M5 14h34v30H5z" fill="${b}"/><path d="M9 9h34v30H9z" fill="${a}"/><path d="M9 14h34M9 33h34M15 9v30M37 9v30" stroke="${b}" stroke-width="2"/>`,
  shirt: (a, b) =>
    `<path d="M15 6l9 4 9-4 12 8-5 10-5-3v23H13V21l-5 3-5-10z" fill="${a}"/><path d="M18 7q6 8 12 0l-2-1q-4 4-8 0z" fill="${b}"/><path d="M13 30h22v4H13z" fill="${b}"/>`,
  trousers: (a, b) =>
    `<path d="M12 5h24l3 39H27l-3-26-3 26H9z" fill="${a}"/><path d="M12 5h24l.4 5H11.600z" fill="${b}"/><path d="M24 10v8" stroke="${b}" stroke-width="2"/>`,
  dress: (a, b) => `<path d="M17 4l3 5h8l3-5 3 2-2 14 9 24H7l9-24-2-14z" fill="${a}"/><path d="M15.500 19h17l1 4h-19z" fill="${b}"/>`,
  shoes: (a, b) =>
    `<path d="M3 18q7 4 11 0 5 9 15 12 15 2 16 9v3H3z" fill="${a}"/><path d="M3 39h42v5H3z" fill="${b}"/><path d="M17 22l-4 5m8-2l-4 5m8-2l-4 5" stroke="${b}" stroke-width="2"/>`,
  cap: (a, b) =>
    `<path d="M8 32q0-20 16-20t16 20z" fill="${a}"/><path d="M8 32h32q5 2 5 6-16-4-37 0z" fill="${b}"/><circle cx="24" cy="12" r="2.500" fill="${b}"/>`,
  ring: (a, b) =>
    `<circle cx="24" cy="31" r="12" fill="none" stroke="${a}" stroke-width="4"/><path d="M17 8h14l4 6-11 10-11-10z" fill="${b}"/><path d="M13 14h22M20 8l4 16 4-16" fill="none" stroke="#fff" stroke-opacity=".6"/>`,
  watch: (a, b) =>
    `<path d="M17 3h14l1 12H16zM16 33h16l-1 12H17z" fill="${a}"/><circle cx="24" cy="24" r="13" fill="${a}"/><circle cx="24" cy="24" r="10" fill="${b}"/><path d="M24 17v7l5 3" fill="none" stroke="#22252b" stroke-width="2"/>`,
  ball: (a, b) =>
    `<circle cx="24" cy="26" r="18" fill="${a}"/><path d="M24 8v36M6 26h36M11 13q9 13 0 26M37 13q-9 13 0 26" fill="none" stroke="${b}" stroke-width="2"/>`,
  disc: (a, b) =>
    `<path d="M5 7h34v37H5z" fill="${b}"/><circle cx="29" cy="25" r="16" fill="${a}"/><circle cx="29" cy="25" r="5.500" fill="${b}"/><circle cx="29" cy="25" r="1.500" fill="${a}"/><circle cx="29" cy="25" r="11" fill="none" stroke="#fff" stroke-opacity=".25"/>`,
  teddy: (a, b) =>
    `<circle cx="14" cy="10" r="5" fill="${a}"/><circle cx="34" cy="10" r="5" fill="${a}"/><circle cx="24" cy="16" r="11" fill="${a}"/><ellipse cx="24" cy="35" rx="12" ry="10" fill="${a}"/><ellipse cx="24" cy="36" rx="7" ry="6" fill="${b}"/><ellipse cx="24" cy="20" rx="5" ry="4" fill="${b}"/><circle cx="20" cy="14" r="1.500" fill="#22252b"/><circle cx="28" cy="14" r="1.500" fill="#22252b"/>`,
};

/** As SVG, in a 48 x 48 box. */
export const packArt = ({ pack, colors }: Pick<Good, 'pack' | 'colors'>): string => SHAPES[pack](...colors);
