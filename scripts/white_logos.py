"""Lists the festivals whose logo is a white mark on nothing, so the site draws it on indigo.

A web page can't look at another site's image, so this reads the answer off the pipeline's own
normalised copies: those logos.py put its dark tile behind, and those that all but vanish on
white. Run it now and then:

    ../festivals/festival-wheel/.venv/bin/python scripts/white_logos.py
"""
import json
from pathlib import Path
from PIL import Image, ImageStat

TILE = (24, 27, 33, 255)   # logos.py's
site = Path(__file__).resolve().parent.parent
logos = site.parent / "festivals" / "festival-wheel" / "logos"


def white(path):
    im = Image.open(path).convert("RGBA")
    on_white = Image.alpha_composite(Image.new("RGBA", im.size, "white"), im).convert("L")
    return im.getpixel((0, 0)) == TILE or ImageStat.Stat(on_white).mean[0] > 250


ids = sorted(p.stem for p in logos.glob("*.png") if white(p))
(site / "src/data/white-logos.json").write_text(json.dumps(ids, indent=1) + "\n")
print(len(ids), "white logos")
