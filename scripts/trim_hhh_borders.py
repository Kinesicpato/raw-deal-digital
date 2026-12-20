"""Quita el borde transparente de las cartas HHH/volley subidas el 19/12
(ventana 20:30-21:45, excepto hhh-time-to-play-the-game.png) y las deja
a la convencion 300x420.

- Recorta al bbox del canal alpha (umbral 16).
- Reescala LANCZOS a 300x420 (las relaciones ya son ~5:7, sin distorsion visible).
- Los .webp se guardan recortados y ademas se escribe su .png con el mismo
  nombre base, porque cardArtUrl() solo resuelve /cards/<id>.png.
"""
import os
from PIL import Image

BASE = r'C:\Users\patri\Downloads\raw-deal\public\cards'
TARGET = (300, 420)
ALPHA_THRESHOLD = 16

PNGS = [
    'volley-this.png',
    'hhh-cause-i-am.png',
    'hhh-i-am-the-game.png',
    'hhh-ive-got-two-words.png',
    'leaping-knee-to-the-face.png',
    'hhh-reverse-neckbreaker.png',
    'hhh-its-all-about-control.png',
    'hhh-shyster-interferes.png',
    'hhh-line-in-the-sand.png',
    'hhh-lunging-choke-hold.png',
    'hhh-making-the-game.png',
    'hhh-paid-laid-and-made.png',
    'hhh-ric-flair-interferes.png',
    'pedigree.png',
    'hhh-you-dont-want-to-play-me.png',
]

WEBPS = [
    'hhh-the-games-keeper.webp',
    'hhh-you-gotta-pay.webp',
    'hhh-flip-over-corner.webp',
    'hhh-king-of-kings.webp',
    '610-17.webp',
]


def trim_resize(path):
    im = Image.open(path).convert('RGBA')
    before = im.size
    mask = im.getchannel('A').point(lambda v: 255 if v > ALPHA_THRESHOLD else 0)
    bbox = mask.getbbox()
    if bbox is None:
        raise RuntimeError(f'{path}: totalmente transparente')
    im = im.crop(bbox)
    rel = im.size[0] / im.size[1]
    im = im.resize(TARGET, Image.LANCZOS)
    return before, im, rel


def main():
    for name in PNGS:
        p = os.path.join(BASE, name)
        before, im, rel = trim_resize(p)
        im.save(p, 'PNG', optimize=True)
        print(f'PNG  {name:36s} {before} -> {im.size} (rel {rel:.3f})')

    for name in WEBPS:
        p = os.path.join(BASE, name)
        before, im, rel = trim_resize(p)
        im.save(p, 'WEBP', quality=92)
        note = ''
        if name != '610-17.webp':
            png_path = os.path.join(BASE, name[:-5] + '.png')
            im.save(png_path, 'PNG', optimize=True)
            note = f'  (+ {os.path.basename(png_path)})'
        else:
            note = '  (sin id de carta, solo recorte)'
        print(f'WEBP {name:36s} {before} -> {im.size} (rel {rel:.3f}){note}')


if __name__ == '__main__':
    main()
