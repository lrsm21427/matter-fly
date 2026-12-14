"""Construct the thickness field of the spills on an 8 by 8 patch of floor."""
from pathlib import Path
import cv2
import numpy as np

rng = np.random.default_rng(20137)
N = 4096
size = N // 4
cv2.setNumThreads(4)


def field(n, dim=size):
    return cv2.resize(rng.standard_normal((n, n), dtype=np.float32), (dim, dim),
                      interpolation=cv2.INTER_CUBIC)


# Screen-aligned coordinates for the initial viewpoint. All water stays
# anchored to the floor as the camera turns.
t = (np.arange(size, dtype=np.float32) + .5) * (8 / size) - 4
x, z = np.meshgrid(t, t)
a = np.arctan2(3.8, 7)
u = np.float32(np.cos(a)) * x - np.float32(np.sin(a)) * z
v = np.float32(np.sin(a)) * x + np.float32(np.cos(a)) * z
u += field(14) * .076 + field(53) * .019 + field(154) * .005
v += field(13) * .071 + field(47) * .017 + field(132) * .005

# Coalesced puddles, branching rivulets and isolated splash satellites.
lobes = [
    (-.47, 1.01, 1.21, .42), (-1.3, .56, .41, .81), (-1.86, .9, .61, .25),
    (-1.99, .59, .22, .23), (-1.54, -.2, .26, .59), (-.96, 1.39, .39, .29),
    (-1.48, 1.59, .63, .13), (-.41, 1.55, .67, .15), (-.18, 1.7, .31, .21),
    (.39, 1.56, .41, .13), (.8, 1.33, .46, .22), (1.33, .79, .32, .6),
    (1.42, .21, .59, .43), (1.73, .49, .41, .19), (2.07, .67, .37, .17),
    (1.26, -.36, .43, .56), (1.8, -.53, .38, .15), (2.27, -.51, .34, .076),
    (.26, -.89, 1.57, .5), (-1.5, -1.02, .46, .37),
    (.94, 1.69, .39, .107), (.39, 1.96, .23, .093), (-.72, 1.92, .185, .114),
    (-2.35, .24, .31, .11), (-1.94, -.3, .22, .12), (1.85, 1.1, .33, .15)
]
dist = np.full_like(x, -10.)
for cx, cz, w, h in lobes:
    d = (1 - np.sqrt(((u-cx) / w)**2 + ((v-cz) / h)**2)) * min(w, h)
    # Smooth union keeps the join wet, even for a narrow neck.
    dist = np.maximum(dist, d) + np.maximum(.068 - np.abs(dist - d), 0)**2 / .272

dist += .0048 * field(226) + .0021 * field(533)
dist = cv2.resize(dist, (N, N), interpolation=cv2.INTER_CUBIC)
dist += .00097 * field(1024, N)
h = np.clip(dist / .029, 0, 1)
h = h * (2-h)
h *= .81 + field(15, N) * .018 + field(64, N)*.006 + field(212, N)*.0015
for i in range(170):
    px, pz, w, l = lobes[rng.integers(len(lobes))]
    angle = rng.uniform(0, np.pi*2)
    px += np.cos(angle) * (w + rng.exponential(.27))
    pz += np.sin(angle) * (l + rng.exponential(.22))
    if abs(px) > 3.04 or abs(pz) > 2.55:
        continue
    px, pz = (px*np.cos(a) + pz*np.sin(a)), (pz*np.cos(a) - px*np.sin(a))
    cx, cy = int((px/8+.5)*N), int((pz/8+.5)*N)
    r = rng.uniform(.55, 1) * (rng.random()**3 * .074 + .009)
    k = int(r * N/8 * 1.5) + 3
    dt = np.arange(-k, k, dtype=np.float32)*8/N/r
    drop = 1 - dt[None,:]**2 - (dt[:,None] * rng.uniform(.8, 1.25))**2
    drop = np.sqrt(np.maximum(drop, 0)) * min(.89, r*23)
    old = h[cy-k:cy+k, cx-k:cx+k]
    old[:] = np.maximum(old, drop)
out = Path(__file__).resolve().parents[1] / 'public/textures/water.png'
out.write_bytes(cv2.imencode('.png', np.uint8(np.clip(h*255, 0, 255)))[1].tobytes())
