"""Builds every app icon / splash / in-app logo from the family's logo.

Source: assets/brand-source/family-logo-original.png (1254x1254 RGB, white background; supplied by the owner 2026-12-05).
Steps: 1) find the outer gold ring (circle fit), 2) make everything outside it transparent with a smooth edge
(-> assets/brand-source/family-logo-transparent.png, 1024 px), 3) resize to every size the stores and the app need.
The artwork itself is not redrawn or recoloured. Run:  python3 design/tools/logo-assets.py
"""
import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'assets/brand-source/family-logo-original.png'
OUT = ROOT / 'apps/mobile/assets/brand'
WHITE = (255, 255, 255, 255)

rgb = Image.open(SRC).convert('RGB'); px = rgb.load(); W, H = rgb.size

# 1) Outer ring: march inward along 360 rays to the first non-white pixel, then least-squares circle fit.
pts = []
for k in range(360):
    a = math.radians(k)
    for r in range(min(W, H) // 2 - 2, min(W, H) // 4, -1):
        x, y = int(W / 2 + r * math.cos(a)), int(H / 2 + r * math.sin(a))
        if sum(px[x, y]) < 690: pts.append((x, y)); break
P = np.array(pts, float)
cx, cy, c = np.linalg.lstsq(np.c_[2 * P[:, 0], 2 * P[:, 1], np.ones(len(P))], (P ** 2).sum(1), rcond=None)[0]
R = math.sqrt(c + cx * cx + cy * cy) + 8  # +8 px keeps the whole ring (fit residual was within ±6.4 px)

# 2) Square crop around the ring, smooth circular alpha (mask drawn 4x and reduced).
box = (round(cx - R), round(cy - R), round(cx + R), round(cy + R))
crop = rgb.crop(box).convert('RGBA'); S = crop.width
mask = Image.new('L', (S * 4, S * 4), 0); ImageDraw.Draw(mask).ellipse((0, 0, S * 4 - 1, S * 4 - 1), fill=255)
crop.putalpha(mask.resize((S, S), Image.LANCZOS))
master = crop.resize((1024, 1024), Image.LANCZOS)
master.save(ROOT / 'assets/brand-source/family-logo-transparent.png')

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
print(f'ring centre ({cx:.1f},{cy:.1f}) r={R - 8:.1f}; written to {OUT}')
