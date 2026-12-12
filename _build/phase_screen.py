#!/usr/bin/env python3
"""Make the turbulence phase screen that drifts behind the portrait as a translucent cloud.

A von Kármán phase screen generated with the FFT method is periodic, so the tile
wraps seamlessly; the page slides it sideways (frozen flow, Taylor's hypothesis).

It also writes a small lossless map of the screen's slopes and curvature, which the
page uses to make the stars behind the cloud move and flicker as the cloud passes them
(seeing): slope tilts the wavefront and shifts the star (image motion), curvature
focuses or spreads the light and changes its brightness (scintillation).

usage: python3 _build/phase_screen.py   ->  assets/images/phase-screen.webp
                                            assets/images/phase-slopes.png
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
IMG = os.path.join(os.path.dirname(HERE), 'assets', 'images')
OUT = os.path.join(IMG, 'phase-screen.webp')
OUT_SLOPES = os.path.join(IMG, 'phase-slopes.png')

N = 512            # pixels (square, periodic)
L0 = 0.35          # outer scale as a fraction of the tile; keeps one big tilt from dominating
SEED = 11
KC = 0.06          # high-frequency softening (cycles per pixel)

rng = np.random.default_rng(SEED)
fx = np.fft.fftfreq(N)                       # cycles per pixel
kx, ky = np.meshgrid(fx, fx)
k2 = kx ** 2 + ky ** 2 + (1.0 / (L0 * N)) ** 2
psd = k2 ** (-11.0 / 12.0)                   # sqrt of the phase PSD  ~ (k^2 + k0^2)^(-11/6)
psd *= np.exp(-(kx ** 2 + ky ** 2) / KC ** 2)   # soften the finest scales so it reads as cloud
psd[0, 0] = 0.0
noise = rng.normal(size=(N, N)) + 1j * rng.normal(size=(N, N))
spec = noise * psd
phase = np.real(np.fft.ifft2(spec))
std = phase.std()
phase = (phase - phase.mean()) / std
# cloud: ink colour whose opacity follows the phase, so the screen has no hard edge of its own
t = np.clip((phase + 0.6) / 3.0, 0, 1)                  # low phase -> clear sky
alpha = (t ** 1.6) * 0.55
ink, mid = np.array([0x1E, 0x2A, 0x47], float), np.array([0x6E, 0x7B, 0x96], float)
rgb = mid + (ink - mid) * t[..., None]
rgba = np.dstack([rgb, alpha * 255]).astype(np.uint8)
Image.fromarray(rgba, 'RGBA').save(OUT, 'WEBP', quality=80, method=6)
print('wrote', OUT, os.path.getsize(OUT), 'bytes')

# slopes (x, y) and curvature (Laplacian) of the same screen, band-limited down to M x M
# by keeping only the lowest M frequencies, so the small map still tiles seamlessly.
M = 128
keep = np.r_[0:M // 2, N - M // 2:N]
small = spec[np.ix_(keep, keep)] / std * (M / N) ** 2
f = np.fft.fftfreq(M) * M / N                    # cycles per pixel of the full tile
qx, qy = np.meshgrid(f, f)
gx = np.real(np.fft.ifft2(small * 2j * np.pi * qx))
gy = np.real(np.fft.ifft2(small * 2j * np.pi * qy))
lap = np.real(np.fft.ifft2(small * -4 * np.pi ** 2 * (qx ** 2 + qy ** 2)))


def to_byte(a):  # zero -> 128, +-3 sigma -> 1 / 255
    return np.clip(128 + a / (3 * a.std()) * 127, 1, 255).astype(np.uint8)


Image.fromarray(np.dstack([to_byte(gx), to_byte(gy), to_byte(lap)]), 'RGB').save(OUT_SLOPES, optimize=True)
print('wrote', OUT_SLOPES, os.path.getsize(OUT_SLOPES), 'bytes')
