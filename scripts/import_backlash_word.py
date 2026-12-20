"""Importa las 30 fotos de cartas de Backlash.docx a public/cards/<id>.png.

Fuente: Backlash.docx (word/media/image1..image30.png, 610x610).
Las fotos traen la carta llena de un fondo negro puro (RGB 0) y ligeramente
aplastada en vertical; se recorta el contenido (pixeles > 8) y se reescala
al tamano estandar 300x420, igual que el resto del banco de cartas.
"""
import os

import numpy as np
from PIL import Image

SRC = r"C:\Users\patri\AppData\Local\Temp\opencode\backlash_docx\x\word\media"
DST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "cards")

CARDS = {
    1: "backstage-ambush-attempt",
    2: "vince-mcmahon-guest-ringside-announcer",
    3: "im-better-than-you",
    4: "would-you-please-shut-the-hell-up",
    5: "you-should-cover-your-eyes",
    6: "singapore-city-singapore",
    7: "backed-by-mr-mcmahon",
    8: "managed-by-vince-mcmahon",
    9: "you-suck-you-suck",
    10: "banned-from-ringside",
    11: "i-want-to-play-the-game",
    12: "take-care-of-number-one",
    13: "show-me-something",
    14: "reap-the-rewards",
    15: "inferno-match",
    16: "old-school-manager",
    17: "you-sanctimonious-son-of-a-bitch",
    18: "no-way-out",
    19: "indian-strap-match",
    20: "its-all-about-the-game",
    21: "managed-by-paul-heyman",
    22: "highlight-reel",
    23: "managed-by-stephanie-mcmahon-helmsley",
    24: "managed-by-theodore-long",
    25: "calgary-alberta-canada",
    26: "jr-style-clubberin",
    27: "givin-em-high-fives",
    28: "managed-by-terri-runnels",
    29: "taunt-the-fans",
    30: "managed-by-william-regal",
}


def content_bbox(img, threshold=8, min_frac=0.25):
    """Caja del contenido de la carta (fondo negro puro queda fuera)."""
    gray = np.asarray(img.convert("L"))
    mask = gray > threshold
    rows = mask.mean(axis=1) > min_frac
    cols = mask.mean(axis=0) > min_frac
    if not rows.any() or not cols.any():
        return None
    ys, xs = np.where(rows)[0], np.where(cols)[0]
    return int(xs[0]), int(ys[0]), int(xs[-1]) + 1, int(ys[-1]) + 1


def main():
    for n, cid in sorted(CARDS.items()):
        src = os.path.join(SRC, f"image{n}.png")
        img = Image.open(src).convert("RGB")
        bbox = content_bbox(img)
        if bbox:
            img = img.crop(bbox)
        result = img.resize((300, 420), Image.LANCZOS)
        out = os.path.join(DST, f"{cid}.png")
        result.save(out, "PNG")
        print(f"image{n} -> {cid}.png  bbox={bbox} final={result.size}")


if __name__ == "__main__":
    main()
