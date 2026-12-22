"""Sorts out the logos that a white tile would hide: `dark` ones get a dark tile, and `blank`
ones, a site builder's empty placeholder, give way to the festival's initials.

A web page can't look at another site's image, so this reads the answer off the pipeline's own
normalised copies. A logo goes on the dark tile if logos.py already put one behind it, or if it
is a mark on nothing that mostly fades on white and stands out on dark. A logo that brings its
own white panel stays on white. Run it now and then:

    ../festivals/festival-wheel/.venv/bin/python scripts/logo_tiles.py [folder of logos]
"""
import json
import sys
from pathlib import Path
from PIL import Image

TILE = (24, 27, 33, 255)       # logos.py's
WHITE, DARK = (255, 255, 255), (42, 44, 56)   # site.css's --deep
SIDE = 64
site = Path(__file__).resolve().parent.parent
logos = Path(sys.argv[1]) if len(sys.argv) > 1 else site.parent / "festivals" / "festival-wheel" / "logos"


def luminance(rgb):
    r, g, b = (c / 3294.6 if c <= 10 else ((c / 255 + .055) / 1.055) ** 2.4 for c in rgb)
    return .2126 * r + .7152 * g + .0722 * b


def seen(pixels, tile):
    """The share of the mark that stands out from the tile."""
    back = luminance(tile) + .05
    hits = 0
    for *rgb, a in pixels:
        y = luminance([(c * a + t * (255 - a)) / 255 for c, t in zip(rgb, tile)]) + .05
        hits += max(y, back) / min(y, back) > 2.6
    return hits / len(pixels)


def tile(path):
    im = Image.open(path).convert("RGBA")
    if im.getpixel((0, 0)) == TILE:
        return "dark"
    every = list(im.resize((SIDE, SIDE), Image.LANCZOS).getdata())
    mark = [p for p in every if p[3] > 102]
    if len(mark) < len(every) * .01:
        return "blank"
    panel = sum(p[3] > 230 and min(p[:3]) > 237 for p in every) / len(every)
    if len(mark) > len(every) * .92 or panel > .15:
        return None
    on_white = seen(mark, WHITE)
    return "dark" if on_white < .3 and seen(mark, DARK) > on_white + .3 else None


found = {"dark": [], "blank": []}
for p in sorted(logos.glob("*.png")):
    if kind := tile(p):
        found[kind].append(p.stem)
(site / "src/data/logo-tiles.json").write_text(json.dumps(found, indent=1) + "\n")
print(len(found["dark"]), "on dark,", len(found["blank"]), "blank")
