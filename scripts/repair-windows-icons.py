from pathlib import Path
from PIL import Image

ICON_DIR = Path("src-tauri/icons")
MASTER = ICON_DIR / "icon.icns"
PNG = ICON_DIR / "icon.png"
ICO = ICON_DIR / "icon.ico"

if not MASTER.is_file():
    raise SystemExit(f"Missing valid icon master: {MASTER}")

with Image.open(MASTER) as source:
    image = source.convert("RGBA")
    if image.size != (1024, 1024):
        raise SystemExit(f"Unexpected ICNS dimensions: {image.size}")
    image.save(PNG, format="PNG", optimize=True)
    image.resize((256, 256), Image.Resampling.LANCZOS).save(
        ICO,
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )

for path in (PNG, ICO):
    with Image.open(path) as check:
        check.verify()

print("Rebuilt and verified Windows ICO and PNG icons from icon.icns.")
