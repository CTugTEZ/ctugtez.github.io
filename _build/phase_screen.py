#!/usr/bin/env python3
"""Make the turbulence phase screen that drifts behind the portrait.

A von Kármán phase screen generated with the FFT method is periodic, so the tile
wraps seamlessly; the page slides it sideways (frozen flow, Taylor's hypothesis).

usage: python3 _build/phase_screen.py   ->  assets/images/phase-screen.webp
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), 'assets', 'images', 'phase-screen.webp')

N = 512            # pixels (square, periodic)
L0 = 0.35          # outer scale as a fraction of the tile; keeps one big tilt from dominating
SEED = 11

rng = np.random.default_rng(SEED)
fx = np.fft.fftfreq(N)                       # cycles per pixel
kx, ky = np.meshgrid(fx, fx)
k2 = kx ** 2 + ky ** 2 + (1.0 / (L0 * N)) ** 2
psd = k2 ** (-11.0 / 12.0)                   # sqrt of the phase PSD  ~ (k^2 + k0^2)^(-11/6)
psd[0, 0] = 0.0
noise = rng.normal(size=(N, N)) + 1j * rng.normal(size=(N, N))
phase = np.real(np.fft.ifft2(noise * psd))
phase = (phase - phase.mean()) / phase.std()
t = np.clip((phase + 2.4) / 4.8, 0, 1)

# site palette: ink -> graphite -> plate
stops = np.array([[0.00, 0x1E, 0x2A, 0x47],
                  [0.50, 0x6E, 0x7B, 0x96],
                  [1.00, 0xE4, 0xE9, 0xEF]], float)
rgb = np.stack([np.interp(t, stops[:, 0], stops[:, c]) for c in (1, 2, 3)], axis=-1)
Image.fromarray(rgb.astype(np.uint8)).save(OUT, 'WEBP', quality=82, method=6)
print('wrote', OUT, os.path.getsize(OUT), 'bytes')
