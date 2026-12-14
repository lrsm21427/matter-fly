"""Generate seamless 4096px PBR maps from scratch. No source images required.

Run with Python 3, numpy, Pillow and opencv-python:
    python tools/make_textures.py

One repeat spans two world units. U follows the length of the spiral.
All scalar maps and the tangent-space normal are linear. Only the albedo
uses sRGB. With Three.js TextureLoader leave flipY enabled.
"""
from pathlib import Path

import cv2
import numpy as np
from PIL import Image


N = 4096
OUT = Path(__file__).resolve().parents[1] / "public" / "textures"
RNG = np.random.default_rng(317423)
F = np.float32
cv2.setNumThreads(4)


def sample(field, coords):
    return cv2.remap(field, *coords, interpolation=cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)


def noise(nx, ny=None, coords=None):
    """Continuous tiled field. Interpolate across the seam, even at low frequencies."""
    ny = ny or nx
    lattice = RNG.standard_normal((ny, nx), dtype=F)
    sx, sy = N // nx, N // ny
    assert sx * nx == sy * ny == N
    enlarged = cv2.resize(np.pad(lattice, 2, mode="wrap"), None, fx=sx, fy=sy,
                          interpolation=cv2.INTER_CUBIC)
    field = enlarged[2*sy:2*sy+N, 2*sx:2*sx+N]
    return sample(field, coords) if coords is not None else field.copy()


def blur(field, radius):
    size = 2 * radius + 1
    padded = cv2.copyMakeBorder(field, radius, radius, radius, radius, cv2.BORDER_WRAP)
    return cv2.blur(padded, (size, size))[radius:-radius, radius:-radius].copy()


def flow():
    """Advect fine grains with the same folds as the coarse structure."""
    def offset():
        return (74 * noise(8) + 21 * noise(32) + 4.1 * noise(128)
                + .75 * noise(512))
    axis = np.arange(N, dtype=F)
    return axis + offset(), axis[:, None] + offset()


def flecks(coords):
    """Sparse curved fibres and fragments, stamped periodically before warping."""
    margin = 96
    marks = np.zeros((N + 2 * margin, N + 2 * margin), F)
    for i in range(6100):
        # Most fragments are short. Longer fibres preferentially follow U.
        a = RNG.uniform(-np.pi, np.pi) if i < 5000 else RNG.normal(0, .32)
        length = RNG.uniform(2, 14) if i < 5000 else RNG.uniform(13, 53)
        width = int(RNG.uniform(2, 7) if i < 5000 else RNG.uniform(1, 4))
        t = np.linspace(-.5, .5, 7)
        bend = RNG.uniform(-1.1, 1.1) * t ** 2
        x = t * np.cos(a) - bend * np.sin(a)
        y = t * np.sin(a) + bend * np.cos(a)
        points = np.rint(RNG.uniform(margin, N + margin, 2) +
                         length * np.stack([x, y], 1)).astype(np.int32)
        cv2.polylines(marks, [points], False, RNG.uniform(.25, 1.) * RNG.choice([-1., 1.]), width)
    marks = cv2.GaussianBlur(marks, (9, 9), 1.35)
    tile = marks[margin:-margin, margin:-margin]
    tile[:margin] += marks[-margin:, margin:-margin]
    tile[-margin:] += marks[:margin, margin:-margin]
    tile[:, :margin] += marks[margin:-margin, -margin:]
    tile[:, -margin:] += marks[margin:-margin, :margin]
    for y, oy in [(slice(None, margin), slice(-margin, None)),
                  (slice(-margin, None), slice(None, margin))]:
        for x, ox in [(slice(None, margin), slice(-margin, None)),
                      (slice(-margin, None), slice(None, margin))]:
            tile[y, x] += marks[oy, ox]
    return sample(tile, coords)


def save(name, *channels, quality=95):
    data = [np.clip(np.rint(c), 0, 255).astype(np.uint8) for c in channels]
    image = Image.fromarray(np.stack(data, axis=-1) if len(data) > 1 else data[0])
    path = OUT / name
    # Retain full chroma resolution for tangent normals and independently packed maps.
    image.save(path, quality=quality, subsampling=0)
    print(f"{name}: {path.stat().st_size / 2**20:.2f} MiB", flush=True)


def normals(height):
    # Compute slopes in world units. PNG rows run downwards, OpenGL +Y upwards.
    scale = .048 * N / 2
    dx = (np.roll(height, 1, 1) - np.roll(height, -1, 1)) * (.5 * scale)
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * (.5 * scale)
    inv = 127.5 / np.sqrt(1. + dx * dx + dy * dy)
    save("normal.jpg", 127.5 + dx * inv, 127.5 + dy * inv, 127.5 + inv, quality=96)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    coords = flow()
    coarse = .88 * noise(8, 8, coords) + .55 * noise(16, 32, coords)
    middle = .76 * noise(32, 64, coords) + .42 * noise(128, 128, coords)
    # Pinched, discontinuous folds, with variability in depth along each valley.
    folds = np.exp(-5.2 * (noise(32, 64, coords) + .18 * middle) ** 2)
    folds *= np.clip(.6 + .38 * noise(16, 32, coords), .04, 1.15)
    grain = noise(256, 256, coords) + .46 * noise(512, 512, coords)
    pores = np.clip(noise(128, 256, coords) * .91 + .32 * grain - 1.28, 0., 1.4)
    pores = blur(pores, 2)
    pieces = flecks(coords)
    micro = noise(1024, 1024, coords)
    pigment = noise(16, 16, coords) + .52 * noise(64, 128, coords)
    damp = np.clip(.42 + .28 * noise(16, 32, coords) + .12 * middle, 0., 1.)
    del coords

    # Keep the floating point height until after normal generation to avoid terracing.
    relief = (.129 * coarse + .049 * middle - .077 * folds - .051 * pores
              + .023 * np.abs(pieces) + (.011 * grain + .0024 * micro) * (1.1 - .48 * damp))
    height = .5 + .54 * np.tanh((relief - relief.mean()) / .54)
    del relief
    save("height.png", 255 * height)
    normals(height)

    # Approximate local sky occlusion by integrating recesses at three radii.
    recess = np.zeros_like(height)
    for radius, weight in [(7, 4.), (32, 1.9), (96, .96)]:
        recess += weight * np.maximum(blur(height, radius) - height, 0.)
    ao = np.exp(-recess - .25 * pores)
    rough = np.clip(.557 - .245 * damp - .023 * coarse + .024 * grain +
                    .012 * micro + .069 * pores + .057 * np.abs(pieces), .24, .71)
    # Organic material is a dielectric. Keep the metalness channel at zero.
    save("orm.jpg", 255 * ao, 255 * rough, np.zeros_like(ao))
    del height, ao, recess, rough

    # Pigmentation only. Direct light, occlusion and highlights belong to the renderer.
    tone = (7.4 * coarse + 6.7 * pigment + 4.8 * middle + 4.3 * grain +
            2.6 * micro - 9. * (folds - .2) - 15. * pores - 6. * (damp - .42))
    tone += 2.7 * RNG.standard_normal((N, N), dtype=F)
    warm = .58 * pigment - .34 * middle
    save("albedo.jpg", 116 + tone + 4 * warm + 55 * pieces,
         65 + .77 * tone - warm + 46 * pieces, 34 + .48 * tone - 2 * warm + 26 * pieces)


if __name__ == "__main__":
    main()
