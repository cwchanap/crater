"""The models made by hand in Harajuku, built into the building chunks with the same UV and colour conventions."""
import gymnasium
import meiji
import townscape

# name -> function(mesh, spec), for the monuments that monuments_harajuku.py plans
BUILDERS: dict = {**meiji.BUILDERS, **gymnasium.BUILDERS, **townscape.BUILDERS}
