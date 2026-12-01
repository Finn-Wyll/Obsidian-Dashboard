"""Draws Inkwell's iPhone app icons, one per skin, into Assets.xcassets.

    python3 ios/icons/make_icons.py

The mark is the same everywhere (an ink drop with a dot of the skin's accent);
each skin gives it its own ground and a small piece of its character.
"""
import json, math, os
from PIL import Image, ImageDraw, ImageFilter

S = 1024
K = 4  # supersampling
OUT = os.path.join(os.path.dirname(__file__), "..", "Inkwell", "Assets.xcassets")


def hexc(h, a=255):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def gradient(top, bottom):
    im = Image.new("RGBA", (S * K, S * K))
    d = ImageDraw.Draw(im)
    t, b = hexc(top), hexc(bottom)
    for y in range(S * K):
        f = y / (S * K - 1)
        d.line([(0, y), (S * K, y)], fill=tuple(int(t[i] + (b[i] - t[i]) * f) for i in range(4)))
    return im


def drop(d, cx, cy, r, tip, fill, dx=0, dy=0):
    """An ink drop: a circle of radius r at (cx, cy) meeting a point at height `tip`."""
    phi = math.acos(r / (cy - tip))
    left = (cx - r * math.sin(phi) + dx, cy - r * math.cos(phi) + dy)
    right = (cx + r * math.sin(phi) + dx, cy - r * math.cos(phi) + dy)
    d.polygon([(cx + dx, tip + dy), right, (cx + dx, cy + dy), left], fill=fill)
    d.ellipse([cx - r + dx, cy - r + dy, cx + r + dx, cy + r + dy], fill=fill)


def mark(im, fill, dot, outline=None, outline_w=0, shadow=None):
    cx, cy, r, tip = 512 * K, 600 * K, 196 * K, 236 * K
    if shadow:
        sh = Image.new("RGBA", im.size, (0, 0, 0, 0))
        drop(ImageDraw.Draw(sh), cx, cy, r, tip, shadow[2], shadow[0] * K, shadow[1] * K)
        im.alpha_composite(sh)
    d = ImageDraw.Draw(im)
    if outline:
        w = outline_w * K
        drop(d, cx, cy, r + w, tip - int(w * 2.2), outline)
    drop(d, cx, cy, r, tip, fill)
    dr = 30 * K
    x, y = cx - 76 * K, cy + 10 * K
    d.ellipse([x - dr, y - dr, x + dr, y + dr], fill=dot)


def finish(im, name):
    im = im.resize((S, S), Image.LANCZOS).convert("RGB")
    folder = os.path.join(OUT, f"{name}.appiconset")
    os.makedirs(folder, exist_ok=True)
    im.save(os.path.join(folder, "icon.png"))
    json.dump(
        {"images": [{"filename": "icon.png", "idiom": "universal", "platform": "ios", "size": "1024x1024"}],
         "info": {"author": "xcode", "version": 1}},
        open(os.path.join(folder, "Contents.json"), "w"), indent=2)


def paper():
    im = gradient("#26335a", "#141a2e")
    mark(im, hexc("#eef2f8"), hexc("#3d7ff2"))
    finish(im, "AppIcon")


def redline():
    im = gradient("#1a0609", "#050203")
    glow = Image.new("RGBA", im.size, (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([250 * K, 300 * K, 774 * K, 860 * K], fill=hexc("#ff2a3d", 90))
    im.alpha_composite(glow.filter(ImageFilter.GaussianBlur(90 * K)))
    # Chromatic split: cyan ghost under the red drop.
    ghost = Image.new("RGBA", im.size, (0, 0, 0, 0))
    mark(ghost, hexc("#29e3ff", 150), hexc("#29e3ff", 0))
    im.alpha_composite(ghost, (-14 * K, 0))
    mark(im, hexc("#ff2a3d"), hexc("#0b0507"))
    d = ImageDraw.Draw(im)
    for y in range(0, S * K, 9 * K):  # scanlines
        d.line([(0, y), (S * K, y)], fill=(0, 0, 0, 70), width=3 * K)
    # HUD corner brackets.
    c, L, w = 120 * K, 120 * K, 14 * K
    for sx, sy in [(1, 1), (-1, 1), (1, -1), (-1, -1)]:
        x0 = c if sx > 0 else S * K - c
        y0 = c if sy > 0 else S * K - c
        d.line([(x0, y0), (x0 + sx * L, y0)], fill=hexc("#ff2a3d", 220), width=w)
        d.line([(x0, y0), (x0, y0 + sy * L)], fill=hexc("#ff2a3d", 220), width=w)
    finish(im, "AppIcon-Redline")


def levelup():
    im = gradient("#fff9e6", "#ffe9a8")
    d = ImageDraw.Draw(im)
    # Halftone dots, bigger towards the bottom right.
    step = 46 * K
    for y in range(0, S * K + step, step):
        for x in range(0, S * K + step, step):
            f = (x + y) / (2 * S * K)
            r = (4 + 13 * f) * K
            ox = (step // 2) if (y // step) % 2 else 0
            d.ellipse([x + ox - r, y - r, x + ox + r, y + r], fill=hexc("#ff2e88", 70))
    # Comic burst behind the drop.
    pts = []
    for i in range(32):
        a = i * math.pi / 16
        rr = (380 if i % 2 == 0 else 300) * K
        pts.append((512 * K + rr * math.cos(a), 560 * K + rr * math.sin(a)))
    d.polygon(pts, fill=hexc("#ffd400"), outline=hexc("#121212"))
    d.line(pts + [pts[0]], fill=hexc("#121212"), width=12 * K)
    mark(im, hexc("#ff2e88"), hexc("#ffffff"), outline=hexc("#121212"), outline_w=22, shadow=(26, 26, hexc("#121212")))
    finish(im, "AppIcon-LevelUp")


def glam():
    im = gradient("#ff8cc6", "#e6007e")
    gloss = Image.new("RGBA", im.size, (0, 0, 0, 0))
    ImageDraw.Draw(gloss).ellipse([-300 * K, -650 * K, 1324 * K, 430 * K], fill=(255, 255, 255, 60))
    im.alpha_composite(gloss.filter(ImageFilter.GaussianBlur(30 * K)))
    mark(im, hexc("#fff5fa"), hexc("#e6007e"), shadow=(0, 18, hexc("#7a0042", 90)))
    d = ImageDraw.Draw(im)

    def sparkle(x, y, r):
        x, y, r = x * K, y * K, r * K
        q = r * 0.22
        d.polygon([(x, y - r), (x + q, y - q), (x + r, y), (x + q, y + q), (x, y + r), (x - q, y + q), (x - r, y), (x - q, y - q)], fill=(255, 255, 255, 240))

    sparkle(760, 250, 88)
    sparkle(250, 330, 46)
    sparkle(800, 760, 38)
    finish(im, "AppIcon-Glam")


paper(); redline(); levelup(); glam()
print("icons written")
