/**
 * The sections of the city east of Shinjuku's map, by the folder and the name of their files: data/ueno/ueno.json is the guide
 * of one, and ueno-map.png and ueno-glow.png beside it are its street map and its lights. Their districts follow those of the
 * west in this order on the title and the maps: one way through the city, so that neighbours stand side by side.
 */
export const SECTIONS = [
  'chuo/gaien',
  'yotsuya/avenue',
  'chuo/iidabashi',
  'wards/kudan',
  'wards/jimbocho',
  'chuo/ochanomizu',
  'ueno/ueno',
  'wards/yanaka',
  'wards/minowa',
  'ginza/asakusa',
  'wards/kuramae',
  'ginza/nihombashi',
  'wards/ningyocho',
  'tokyo/tile',
  'marunouchi/ginza',
  'wards/tsukiji',
  'wards/tsukishima',
  'wards/kiyosumi',
  'wards/monzennakacho',
  'wards/kameido',
  'wards/ojima',
  'wards/sunamachi',
  'marunouchi/kasumigaseki',
  'ginza/toranomon',
  'marunouchi/akasaka',
  'ginza/aoyama',
  'minato/nogizaka',
  'minato/roppongi',
  'minato/azabu',
  'minato/shiba',
  'minato/shimbashi',
  'minato/mita',
  'minato/odaiba',
  'wards/aomi',
  'wards/ariake',
  'wards/toyosu',
  'wards/tatsumi',
  'wards/shinkiba',
  'wards/wakasu',
  'wards/uminomori',
  'minato/shirokane',
  'minato/shinagawa',
  'keikyu/tokaido',
  'keikyu/kamata',
  'keikyu/haneda',
];

/**
 * The guides of the lines that run through several sections: the Yamanote Line from Ueno to Shinagawa, the Marunouchi and the
 * Ginza Line. The last takes over platforms in a station of the one before it.
 */
export const LINES = ['shinagawa/line', 'marunouchi/line', 'ginza/line'];
