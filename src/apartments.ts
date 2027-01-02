/**
 * The apartments one can rent (docs/apartments.md): where each is in the city, and the layouts they come in. The room's
 * frame is that of a store: origin in the middle of the window wall, +z out over the street, +x to the right of someone
 * outside who looks in, so that the room is z -depth..0.
 */
import type { Words } from './language';

export type FurnitureKind =
  | 'bath'
  | 'bed'
  | 'chair'
  | 'counter'
  | 'desk'
  | 'dining'
  | 'fridge'
  | 'island'
  | 'lamp'
  | 'plant'
  | 'rug'
  | 'screen'
  | 'shelf'
  | 'sofa'
  | 'table'
  | 'tv'
  | 'wardrobe';

/** Which side of a piece is its front. */
export type Facing = '+x' | '-x' | '+z' | '-z';

export interface Furniture {
  kind: FurnitureKind;
  /** Its footprint: x0, x1, z0, z1. */
  at: readonly [number, number, number, number];
  front: Facing;
}

export interface Layout {
  /** What it is called, and its floor space in m2. */
  type: Words;
  area: number;
  /** m: width along the window, depth and height. */
  size: readonly [width: number, depth: number, height: number];
  /** The window: from x0 to x1, from its sill to its top. */
  window: readonly [x0: number, x1: number, sill: number, top: number];
  /** The front door, in the back wall. */
  door: readonly [x0: number, x1: number];
  /** Where one stands on coming in, with the window ahead. */
  arrive: readonly [x: number, z: number];
  /** Lamps in the ceiling. */
  lamps: readonly (readonly [x: number, z: number])[];
  furniture: readonly Furniture[];
}

const piece = (kind: FurnitureKind, front: Facing, ...at: [number, number, number, number]): Furniture => ({ kind, at, front });

export const LAYOUTS = {
  studio: {
    type: ['ワンルーム', 'Studio', '套房'],
    area: 26,
    size: [4.4, 6, 2.6],
    window: [-1.9, 1.9, 0.35, 2.3],
    door: [0.85, 1.75],
    arrive: [0.6, -3.6],
    lamps: [
      [0.1, -2],
      [1.2, -5],
    ],
    furniture: [
      piece('bath', '+x', -2.2, -0.3, -6, -4.35),
      piece('counter', '+x', -2.2, -1.6, -4.35, -3),
      piece('fridge', '+x', -2.2, -1.58, -2.98, -2.38),
      piece('desk', '+x', -2.2, -1.62, -1.75, -0.45),
      piece('chair', '-x', -1.5, -1.02, -1.34, -0.86),
      piece('bed', '-z', 1.12, 2.2, -2.45, -0.35),
      piece('rug', '+x', -0.75, 0.95, -2.3, -0.5),
      piece('table', '+x', -0.45, 0.15, -1.9, -0.95),
      piece('shelf', '-x', 1.85, 2.2, -3.75, -2.75),
      piece('plant', '+x', 1.8, 2.15, -4.25, -3.9),
    ],
  },
  family: {
    type: ['1LDK', 'One bedroom', '一房一廳'],
    area: 49,
    size: [7, 7, 2.6],
    window: [-3.1, 3.1, 0.12, 2.35],
    door: [1.7, 2.6],
    arrive: [0.15, -4],
    lamps: [
      [-1.6, -2.1],
      [2.2, -1.7],
      [0.3, -5.3],
    ],
    furniture: [
      piece('bath', '+x', -3.5, -1.1, -7, -5.1),
      piece('counter', '+z', -3.5, -1.72, -5.1, -4.5),
      piece('fridge', '+z', -1.72, -1.1, -5.1, -4.45),
      piece('dining', '+x', -0.35, 0.45, -6.5, -5.2),
      piece('chair', '-x', 0.55, 1, -6.4, -5.95),
      piece('chair', '-x', 0.55, 1, -5.7, -5.25),
      piece('tv', '+x', -3.5, -3.05, -3.1, -1.1),
      piece('rug', '+x', -2.85, -0.75, -3.4, -0.8),
      piece('table', '+x', -2.35, -1.7, -2.7, -1.5),
      piece('sofa', '-x', -1.15, -0.25, -3.1, -1.1),
      piece('screen', '-x', 0.56, 0.68, -2.9, -1.0),
      piece('bed', '-x', 1.45, 3.5, -2.2, -0.65),
      piece('lamp', '-x', 3.05, 3.4, -0.5, -0.15),
      piece('wardrobe', '-x', 2.9, 3.5, -4.9, -3.1),
      piece('plant', '+x', -3.35, -2.95, -0.65, -0.25),
    ],
  },
  penthouse: {
    type: ['ペントハウス', 'Penthouse', '頂樓公寓'],
    area: 72,
    size: [9, 8, 3],
    window: [-4.35, 4.35, 0.08, 2.8],
    door: [2.6, 3.6],
    arrive: [0.9, -4.6],
    lamps: [
      [-2.4, -2],
      [3, -2],
      [-2.6, -4.9],
      [2, -5.9],
    ],
    furniture: [
      piece('bath', '+x', -4.5, -1.7, -8, -6.5),
      piece('counter', '+z', -4.5, -2.35, -6.5, -5.9),
      piece('fridge', '+z', -2.33, -1.7, -6.5, -5.85),
      piece('island', '-z', -4.1, -1.7, -4.95, -4.15),
      piece('dining', '+z', 0, 1.7, -7.2, -6.3),
      piece('chair', '+z', 0.15, 0.6, -7.75, -7.3),
      piece('chair', '+z', 1.05, 1.5, -7.75, -7.3),
      piece('tv', '+x', -4.5, -4.05, -3.2, -1),
      piece('rug', '+x', -3.75, -0.7, -3.5, -0.7),
      piece('table', '+x', -2.75, -2, -2.8, -1.4),
      piece('sofa', '-x', -1.35, -0.4, -3.3, -0.9),
      piece('plant', '+x', -4.35, -3.9, -0.65, -0.2),
      piece('screen', '-x', 1.7, 1.82, -3.2, -1.0),
      piece('bed', '-x', 2.35, 4.5, -2.9, -1.1),
      piece('lamp', '-x', 4.05, 4.4, -0.65, -0.3),
      piece('shelf', '-x', 4.12, 4.5, -4.4, -3.2),
      piece('wardrobe', '-x', 3.9, 4.5, -6.5, -4.6),
      piece('plant', '-x', 3.95, 4.4, -7.85, -7.4),
    ],
  },
} as const satisfies Record<string, Layout>;

/** What a room is painted and furnished in. */
export interface Colours {
  wall: number;
  /** The wall behind the bed and the television. */
  feature: number;
  floor: number;
  wood: number;
  cloth: number;
  accent: number;
}

export const COLOURS = {
  oak: { wall: 0xece5d8, feature: 0x7f9a8c, floor: 0xb98d5e, wood: 0xc9a06d, cloth: 0x5d7f9c, accent: 0xe0a33a },
  walnut: { wall: 0xe6e0d6, feature: 0x3f4d5c, floor: 0x7a5236, wood: 0x6b4630, cloth: 0xb9b0a2, accent: 0xc2553d },
  plum: { wall: 0xe9e2e4, feature: 0x7a4a62, floor: 0x9a7452, wood: 0x3d3536, cloth: 0x8d6a9f, accent: 0xf0c36a },
  matcha: { wall: 0xefebdf, feature: 0x9bab74, floor: 0xcaa574, wood: 0xd8b98a, cloth: 0x6f8557, accent: 0xd9734e },
} as const satisfies Record<string, Colours>;

/** An apartment, of those that the game brings or that world.json lists instead. */
export interface Apartment {
  id: string;
  /** The building's name, and the number on the door. */
  nameJa: string;
  name: string;
  number: string;
  /** The floor it is on, counted from 1 at the street, and how high that is. */
  storey: number;
  y: number;
  /**
   * A point on the building's outer wall, under the middle of the window and in the middle of the street entrance, and
   * which way that wall faces, as three.js turns +z.
   */
  x: number;
  z: number;
  yaw: number;
  /** ¥ a month. */
  rent: number;
  /** What one sees from the window. */
  view: Words;
  layout: keyof typeof LAYOUTS;
  colours: keyof typeof COLOURS;
}

/** m the window is set back from the building's outer wall. */
export const SET_BACK = 0.25;

/** The buildings are the map's own, picked for a wall over an open view; what they are called is made up. */
export const APARTMENTS: readonly Apartment[] = [
  {
    id: 'kabukicho',
    nameJa: '歌舞伎町ハイツ',
    name: 'Kabukicho Heights',
    number: '1303',
    storey: 13,
    y: 31.92,
    x: 225.8,
    z: -630.6,
    yaw: 2.9356,
    rent: 98_000,
    view: ['歌舞伎町のネオン', 'The neon of Kabukicho', '歌舞伎町的霓虹燈'],
    layout: 'studio',
    colours: 'plum',
  },
  {
    id: 'gyoen',
    nameJa: '御苑パークサイド',
    name: 'Gyoen Parkside',
    number: '902',
    storey: 9,
    y: 29.04,
    x: 684.4,
    z: 140.4,
    yaw: -0.3406,
    rent: 238_000,
    view: ['新宿御苑とドコモタワー', 'Shinjuku Gyoen and the Docomo tower', '新宿御苑與DoCoMo大樓'],
    layout: 'family',
    colours: 'matcha',
  },
  {
    id: 'yoyogi',
    nameJa: 'メゾン代々木',
    name: 'Maison Yoyogi',
    number: '805',
    storey: 8,
    y: 23.87,
    x: -233.55,
    z: 878.14,
    yaw: -3.1385,
    rent: 112_000,
    view: ['西新宿の高層ビル', 'The towers of Nishi-Shinjuku', '西新宿的高樓'],
    layout: 'studio',
    colours: 'oak',
  },
  {
    id: 'harajuku',
    nameJa: 'コーポ原宿',
    name: 'Corpo Harajuku',
    number: '601',
    storey: 6,
    y: 19.4,
    x: 400.4,
    z: 2171.8,
    yaw: 1.9656,
    rent: 265_000,
    view: ['原宿の街並み', 'The shops of Harajuku', '原宿的商店街'],
    layout: 'family',
    colours: 'oak',
  },
  {
    id: 'shibuya',
    nameJa: '渋谷南レジデンス',
    name: 'Shibuya South Residence',
    number: '1204',
    storey: 12,
    y: 36.74,
    x: 96.25,
    z: 3742.15,
    yaw: -1.7798,
    rent: 288_000,
    view: ['渋谷駅前の高層ビル', 'The towers round Shibuya Station', '澀谷站周圍的高樓'],
    layout: 'family',
    colours: 'walnut',
  },
  {
    id: 'scramble',
    nameJa: 'スクランブルテラス',
    name: 'Scramble Terrace',
    number: '1101',
    storey: 11,
    y: 40,
    x: -22.75,
    z: 3348.75,
    yaw: -0.7712,
    rent: 640_000,
    view: ['スクランブル交差点と109', 'The Scramble Crossing and 109', '全向十字路口與109'],
    layout: 'penthouse',
    colours: 'walnut',
  },
];
