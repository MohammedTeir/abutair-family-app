"""Builds every app icon / splash / in-app logo from the family's logo.

Source: assets/brand-source/family-logo-cutout.png (1138x1120 RGBA, already cut out by the owner, 2026-12-06: transparent
outside the gold ring, opaque white disc inside). It replaces the earlier automatic cut, whose edge was not accurate.
Steps: 1) pad to a square around the artwork, 2) soften the hard 0/255 edge by half a pixel, 3) resize to every size the
stores and the app need. The artwork itself is not redrawn or recoloured. Run:  python3 design/tools/logo-assets.py
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'assets/brand-source/family-logo-cutout.png'
OUT = ROOT / 'apps/mobile/assets/brand'
WHITE = (255, 255, 255, 255)

src = Image.open(SRC).convert('RGBA')
bbox = src.getchannel('A').getbbox(); art = src.crop(bbox)
S = max(art.size)
square = Image.new('RGBA', (S, S), (255, 255, 255, 0)); square.alpha_composite(art, ((S - art.width) // 2, (S - art.height) // 2))
alpha = square.getchannel('A').filter(ImageFilter.GaussianBlur(0.6))
square.putalpha(alpha)
master = square.resize((1024, 1024), Image.LANCZOS)

def logo(px_: int) -> Image.Image:
    return master.resize((px_, px_), Image.LANCZOS)

def centered(canvas: int, img: Image.Image, bg=(0, 0, 0, 0)) -> Image.Image:
    out = Image.new('RGBA', (canvas, canvas), bg); out.alpha_composite(img, ((canvas - img.width) // 2, (canvas - img.height) // 2)); return out

def silhouette(px_: int, cut=690) -> Image.Image:
    """One-colour version for Android themed icons: every non-white part of the artwork becomes white."""
    im = logo(px_); a = np.array(im); fg = (a[:, :, :3].astype(int).sum(2) < cut) & (a[:, :, 3] > 128)
    out = np.zeros_like(a); out[..., :3] = 255; out[..., 3] = fg * 255
    return Image.fromarray(out).filter(ImageFilter.MedianFilter(3))

OUT.mkdir(parents=True, exist_ok=True)
centered(1024, logo(940), WHITE).convert('RGB').save(OUT / 'icon.png')            # iOS + store (iOS rounds corners)
centered(1024, logo(660)).save(OUT / 'adaptive-foreground.png')                    # Android: inside the 66% safe zone
centered(1024, silhouette(660)).save(OUT / 'adaptive-monochrome.png')              # Android 13+ themed icon
logo(600).save(OUT / 'splash.png'); logo(600).save(OUT / 'splash-dark.png')        # white disc reads on both backgrounds
for s in (1, 2, 3): logo(150 * s).save(OUT / ('logo.png' if s == 1 else f'logo@{s}x.png'))  # welcome screen, 150 pt
print(f'source {src.size}, artwork {art.size}; written to {OUT}')
