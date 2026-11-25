#!/usr/bin/env python3
"""
Generate downscaled, Gaussian-blurred JPEG previews in public/images-preview/
from all high-resolution assets in protected-media/images/.

Raster images (PNG/JPG/WEBP) are resized to max width 420px and blurred via Pillow.
SVG diagrams are first rasterized via headless Chromium (Playwright) and then blurred
so raw XML/text inside protected SVGs is never leaked publicly.
"""

from __future__ import annotations

import io
import os
import sys
from pathlib import Path

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = ROOT / "protected-media" / "images"
DST_DIR = ROOT / "public" / "images-preview"
MAX_WIDTH = 420
BLUR_RADIUS = 4.5
JPEG_QUALITY = 48
RASTER_EXTS = {".png", ".jpg", ".jpeg", ".webp"}


def _blur_and_save(img: Image.Image, dest: Path) -> None:
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        bg = Image.new("RGBA", rgba.size, (248, 250, 252, 255))
        bg.alpha_composite(rgba)
        rgb = bg.convert("RGB")
    else:
        rgb = img.convert("RGB")

    w, h = rgb.size
    if w > MAX_WIDTH:
        new_h = max(1, round(h * (MAX_WIDTH / w)))
        rgb = rgb.resize((MAX_WIDTH, new_h), Image.Resampling.LANCZOS)

    blurred = rgb.filter(ImageFilter.GaussianBlur(radius=BLUR_RADIUS))
    dest.parent.mkdir(parents=True, exist_ok=True)
    blurred.save(dest, format="JPEG", quality=JPEG_QUALITY, optimize=True)


def _rasterize_svgs(svg_paths: list[tuple[Path, Path]]) -> None:
    if not svg_paths:
        return
    from playwright.sync_api import sync_playwright

    candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    ]
    with sync_playwright() as p:
        browser = None
        for exe in candidates:
            if os.path.exists(exe):
                browser = p.chromium.launch(executable_path=exe, args=["--headless=new"])
                break
        if browser is None:
            browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1200, "height": 900}, device_scale_factor=1)
        for src, dst in svg_paths:
            svg_markup = src.read_text(encoding="utf-8")
            html = (
                "<!DOCTYPE html><html><body style='margin:0;padding:12px;background:#f8fafc;'>"
                f"<div id='wrap' style='display:inline-block'>{svg_markup}</div></body></html>"
            )
            page.set_content(html, wait_until="load")
            png_bytes = page.locator("#wrap").screenshot()
            with Image.open(io.BytesIO(png_bytes)) as img:
                _blur_and_save(img, dst)
        browser.close()


def main() -> int:
    if not SRC_DIR.exists():
        print(f"Source directory not found: {SRC_DIR}", file=sys.stderr)
        return 1

    DST_DIR.mkdir(parents=True, exist_ok=True)
    svg_queue: list[tuple[Path, Path]] = []
    expected_outputs: set[Path] = set()
    count = 0

    for src in sorted(SRC_DIR.rglob("*")):
        if not src.is_file():
            continue
        ext = src.suffix.lower()
        rel_jpg = src.relative_to(SRC_DIR).with_suffix(".jpg")
        dst = DST_DIR / rel_jpg
        expected_outputs.add(dst)

        if ext in RASTER_EXTS:
            with Image.open(src) as img:
                _blur_and_save(img, dst)
            count += 1
        elif ext == ".svg":
            svg_queue.append((src, dst))
            count += 1

    _rasterize_svgs(svg_queue)

    # Prune stale previews that no longer exist in protected-media/images
    for existing in list(DST_DIR.rglob("*")):
        if existing.is_file() and existing not in expected_outputs:
            existing.unlink()

    print(f"Generated {count} blurred preview JPEG(s) in {DST_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
