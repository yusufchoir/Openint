"""Genera build/openint.ico a partir de web/favicon.png para el ejecutable."""
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parent.parent
src = root / "web" / "favicon.png"
out = root / "build" / "openint.ico"
out.parent.mkdir(exist_ok=True)

img = Image.open(src).convert("RGBA")
img.save(out, sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print(f"Icono: {out}")
