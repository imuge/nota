from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

SCALE = 4
SIZE = 128 * SCALE
BG = (32, 36, 43, 255)
FG = (255, 255, 255, 255)

img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
draw = ImageDraw.Draw(img)
draw.rounded_rectangle(
    [4 * SCALE, 4 * SCALE, 124 * SCALE, 124 * SCALE],
    radius=26 * SCALE,
    fill=BG,
)

points = [
    (38 * SCALE, 96 * SCALE),
    (38 * SCALE, 32 * SCALE),
    (90 * SCALE, 96 * SCALE),
    (90 * SCALE, 32 * SCALE),
]
width = 11 * SCALE
draw.line(points, fill=FG, width=width, joint="curve")
radius = width // 2
for x, y in (points[0], points[-1], points[1], points[2]):
    draw.ellipse([x - radius, y - radius, x + radius, y + radius], fill=FG)

icon_128 = img.resize((128, 128), Image.LANCZOS)
icon_128.save(OUT / "128.png")
for size in (48, 32, 16):
    icon_128.resize((size, size), Image.LANCZOS).save(OUT / f"{size}.png")

(OUT / "icon.svg").write_text(
    """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect x="4" y="4" width="120" height="120" rx="26" fill="#20242b"/>
  <path d="M38 96V32l52 64V32" fill="none" stroke="#ffffff" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
""",
    encoding="utf-8",
)
