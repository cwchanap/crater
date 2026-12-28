/**
 * The sections of the city east of Shinjuku's map, by the folder and the name of their files: data/ueno/ueno.json is the guide
 * of one, and ueno-map.png and ueno-glow.png beside it are its street map and its lights. Their districts follow those of the
 * west in this order on the title and the maps: one way through the city, so that neighbours stand side by side.
 */
export const SECTIONS = [
  'chuo/gaien',
  'yotsuya/avenue',
  'chuo/iidabashi',
  'chuo/ochanomizu',
  'ueno/ueno',
  'tokyo/tile',
  'marunouchi/ginza',
  'marunouchi/kasumigaseki',
  'marunouchi/akasaka',
  'minato/nogizaka',
  'minato/roppongi',
  'minato/azabu',
  'minato/shiba',
  'minato/shimbashi',
  'minato/mita',
  'minato/odaiba',
  'minato/shirokane',
  'minato/shinagawa',
  'keikyu/tokaido',
  'keikyu/kamata',
  'keikyu/haneda',
];

/** The guides of the lines that run through several sections: the Yamanote Line from Ueno to Shinagawa, the Marunouchi Line. */
export const LINES = ['shinagawa/line', 'marunouchi/line'];
