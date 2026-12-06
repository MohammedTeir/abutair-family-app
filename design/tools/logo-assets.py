"""Builds every app icon / splash / in-app logo from the family's logo.

Source: assets/brand-source/family-logo-cutout.png (1138x1120 RGBA, already cut out by the owner, 2026-12-06: transparent
outside the gold ring, opaque white disc inside). It replaces the earlier automatic cut, whose edge was not accurate.
Steps: 1) pad to a square around the artwork, 2) smooth the hard, stepped 0/255 edge (smooth_edge below: the ring's
outline radius is measured at every angle, smoothed along the ring, and redrawn as an anti-aliased edge; pixels inside
the ring keep their colour), 3) resize to every size the stores and the app need. The artwork itself is not redrawn or
recoloured. Run:  python3 design/tools/logo-assets.py
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'assets/brand-source/family-logo-cutout.png'
OUT = ROOT / 'apps/mobile/assets/brand'
WHITE = (255, 255, 255, 255)

def smooth_edge(img: Image.Image, inset: float = 0.6, window_deg: float = 3.0) -> Image.Image:
    """Replace the stepped cut-out edge with a smooth, anti-aliased one. Only pixels within a few px of the edge change."""
    rgba = np.array(img).astype(np.float32); a = rgba[..., 3] > 127; H, W = a.shape
    p = np.pad(a, 1); edge = a & ~(p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:])
    ys, xs = np.nonzero(edge); x = xs + 0.5; y = ys + 0.5
    M = np.stack([x * x, x * y, y * y, x, y], 1); A, B, C, D, E = np.linalg.lstsq(M, np.ones_like(x), rcond=None)[0]
    cx, cy = np.linalg.solve([[2 * A, B], [B, 2 * C]], [-D, -E])
    # Outline radius per 0.25 degree, gaps filled, then a circular moving average along the ring.
    bins = 1440; th = ((np.arctan2(y - cy, x - cx) + np.pi) / (2 * np.pi) * bins).astype(int) % bins
    r = np.hypot(x - cx, y - cy) + 0.5
    acc = np.bincount(th, r, bins); cnt = np.bincount(th, minlength=bins); have = cnt > 0
    R = np.interp(np.arange(bins), np.nonzero(have)[0], acc[have] / cnt[have], period=bins)
    k = int(window_deg / 360 * bins) | 1; R = np.convolve(np.r_[R[-k:], R, R[:k]], np.ones(k) / k, 'same')[k:-k] - inset
    # Coverage by 4x4 supersampling of the smooth boundary.
    cov = np.zeros((H, W), np.float32); n = 4
    for sy in range(n):
        for sx in range(n):
            X, Y = np.meshgrid(np.arange(W) + (sx + 0.5) / n, np.arange(H) + (sy + 0.5) / n)
            t = ((np.arctan2(Y - cy, X - cx) + np.pi) / (2 * np.pi) * bins).astype(int) % bins
            cov += np.hypot(X - cx, Y - cy) <= R[t]
    cov /= n * n
    # A pixel newly covered but transparent in the source takes the colour of its nearest opaque neighbour inward.
    holes = (cov > 0) & ~a
    if holes.any():
        hy, hx = np.nonzero(holes); d = np.hypot(hx + 0.5 - cx, hy + 0.5 - cy)
        for step in (1, 2, 3, 4):
            iy = np.clip(np.round(hy + 0.5 - (hy + 0.5 - cy) / d * step - 0.5).astype(int), 0, H - 1)
            ix = np.clip(np.round(hx + 0.5 - (hx + 0.5 - cx) / d * step - 0.5).astype(int), 0, W - 1)
            ok = a[iy, ix] & holes[hy, hx]
            rgba[hy[ok], hx[ok], :3] = rgba[iy[ok], ix[ok], :3]; holes[hy[ok], hx[ok]] = False
    rgba[..., 3] = np.round(cov * 255)
    return Image.fromarray(rgba.astype(np.uint8), 'RGBA')


src = Image.open(SRC).convert('RGBA')
bbox = src.getchannel('A').getbbox(); art = src.crop(bbox)
S = max(art.size)
square = Image.new('RGBA', (S, S), (255, 255, 255, 0)); square.alpha_composite(art, ((S - art.width) // 2, (S - art.height) // 2))
square = smooth_edge(square)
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
