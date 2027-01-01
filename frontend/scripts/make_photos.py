"""Makes the small WebP copies of public/images/*.jpg and the list of their sizes (src/data/photos.json).

Run from the repo root after adding or changing a photo:  backend/.venv/Scripts/python.exe frontend/scripts/make_photos.py
"""

import json
from pathlib import Path

from PIL import Image

FRONTEND = Path(__file__).resolve().parents[1]
IMAGES = FRONTEND / "public" / "images"
OUT = IMAGES / "webp"
WIDTHS = (480, 960, 1440)

OUT.mkdir(exist_ok=True)
sizes = {}
for jpg in sorted(IMAGES.glob("*.jpg")):
    if jpg.stem == "share":  # only for link previews, which want a JPG
        continue
    with Image.open(jpg) as img:
        img = img.convert("RGB")
        # The steps clearly below the photo's own width, then the photo itself
        sizes[jpg.stem] = [w for w in WIDTHS if w < img.width * 0.85] + [img.width]
        for w in sizes[jpg.stem]:
            small = img if w == img.width else img.resize((w, round(img.height * w / img.width)), Image.LANCZOS)
            small.save(OUT / f"{jpg.stem}-{w}.webp", quality=76, method=6)
(FRONTEND / "src" / "data" / "photos.json").write_text(json.dumps(sizes, indent=2) + "\n", encoding="utf-8", newline="\n")
print(f"{len(sizes)} photos, {sum(map(len, sizes.values()))} WebP files")
