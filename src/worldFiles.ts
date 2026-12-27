/**
 * The files under public/world/ that the game cannot start without, the tiles aside: `world.json` names those. Each with
 * its rough share of the download, so the bar moves evenly before sizes are known. Without imports, as
 * scripts/check-world.mjs reads it too.
 */
export const START_FILES = {
  'world.json': 6,
  'skyline.glb': 7,
  'station.json': 2,
  'station.glb': 3,
  'collision.json': 7,
  'props.glb': 4,
  'stores.glb': 2,
  'character.glb': 1,
  'railway.json': 1,
  'train.glb': 2,
  'glow.png': 8,
  'minimap.png': 12,
} as const;
