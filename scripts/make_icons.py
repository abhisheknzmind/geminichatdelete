"""Generates the extension icons (16/32/48/128 px) into icons/.

Usage: python3 scripts/make_icons.py   (requires Pillow)
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"
S = 1024  # draw large, then downscale for crisp edges

TOP = (234, 67, 53)  # red
BOTTOM = (180, 32, 64)  # deep raspberry
WHITE = (255, 255, 255, 255)


def gradient_tile() -> Image.Image:
    grad = Image.new("RGBA", (S, S))
    px = grad.load()
    for y in range(S):
        t = y / (S - 1)
        c = tuple(round(TOP[i] + (BOTTOM[i] - TOP[i]) * t) for i in range(3)) + (255,)
        for x in range(S):
            px[x, y] = c
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, S - 1, S - 1), radius=int(S * 0.22), fill=255)
    tile = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    tile.paste(grad, mask=mask)
    return tile


def draw_trash(img: Image.Image) -> None:
    d = ImageDraw.Draw(img)
    stroke = int(S * 0.065)
    # handle
    d.rounded_rectangle((S * 0.40, S * 0.20, S * 0.60, S * 0.30), radius=stroke // 2, outline=WHITE, width=stroke)
    # lid
    d.rounded_rectangle((S * 0.22, S * 0.28, S * 0.78, S * 0.28 + stroke), radius=stroke // 2, fill=WHITE)
    # can body (outline)
    d.rounded_rectangle((S * 0.29, S * 0.36, S * 0.71, S * 0.80), radius=int(S * 0.06), outline=WHITE, width=stroke)
    # slots
    for x in (0.43, 0.57):
        cx = S * x
        d.rounded_rectangle((cx - stroke / 2, S * 0.47, cx + stroke / 2, S * 0.69), radius=stroke // 2, fill=WHITE)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    icon = gradient_tile()
    draw_trash(icon)
    for size in (16, 32, 48, 128):
        icon.resize((size, size), Image.LANCZOS).save(OUT / f"icon{size}.png", optimize=True)
        print(f"wrote icons/icon{size}.png")


if __name__ == "__main__":
    main()
