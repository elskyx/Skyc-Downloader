"""Regenerate Skyc app icons (desktop + Android) from one master mark.

Master: assets/logos/png/skyc-app-icon-512.png, drawn full-bleed so Android's
adaptive mask and Windows' ICO both crop cleanly.
"""
import io
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, "public")
SRC = os.path.join(PUB, "assets", "logos", "png", "skyc-app-icon-512.png")

ACCENT = (217, 119, 87, 255)
INK = (28, 27, 25, 255)
CREAM = (250, 249, 245, 255)
SPARK = (243, 214, 196, 255)


def draw_mark(size, padding=0.0, rounded=True):
    """Re-render the mark at any size so nothing is upscaled from 512."""
    s = 1024
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    radius = int(s * 0.225)
    if rounded:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=radius, fill=ACCENT)
    else:
        d.rectangle([0, 0, s, s], fill=ACCENT)

    inner = int(s * (1 - padding * 2))
    off = (s - inner) // 2
    k = inner / 1024.0

    def px(v):
        return off + int(v * k)

    # Arrow shaft + head
    shaft_w = int(96 * k)
    d.rounded_rectangle(
        [px(464), px(256), px(464) + shaft_w, px(608)], radius=shaft_w // 2, fill=CREAM
    )
    d.polygon(
        [(px(292), px(548)), (px(732), px(548)), (px(512), px(788))], fill=CREAM
    )
    # Bar
    d.rounded_rectangle(
        [px(258), px(832), px(766), px(832) + int(70 * k)],
        radius=int(35 * k),
        fill=INK,
    )
    # Spark
    d.ellipse([px(672), px(200), px(824), px(352)], fill=SPARK)

    if size != s:
        img = img.resize((size, size), Image.LANCZOS)
    return img


def rounded_mask(size, radius_ratio=0.225):
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle(
        [0, 0, size - 1, size - 1], radius=int(size * radius_ratio), fill=255
    )
    return m


def circle_mask(size):
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).ellipse([0, 0, size - 1, size - 1], fill=255)
    return m


def save(img, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, "PNG", optimize=True)
    print("wrote", os.path.relpath(path, ROOT), img.size)


def main():
    master = draw_mark(1024)

    # ---- Web / PWA ----
    for size in (16, 32, 64, 128, 256, 512):
        save(master.resize((size, size), Image.LANCZOS), os.path.join(PUB, "assets", "logos", "png", f"skyc-app-icon-{size}.png"))
    save(master.resize((256, 256), Image.LANCZOS), os.path.join(PUB, "assets", "logos", "png", "favicon.png"))
    save(master.resize((32, 32), Image.LANCZOS), os.path.join(PUB, "favicon.png"))

    # ---- Tauri (Windows desktop) ----
    icons = os.path.join(ROOT, "src-tauri", "icons")
    save(master.resize((32, 32), Image.LANCZOS), os.path.join(icons, "32x32.png"))
    save(master.resize((128, 128), Image.LANCZOS), os.path.join(icons, "128x128.png"))
    save(master.resize((256, 256), Image.LANCZOS), os.path.join(icons, "128x128@2x.png"))
    save(master.resize((512, 512), Image.LANCZOS), os.path.join(icons, "icon.png"))

    ms_store = {
        "Square30x30Logo.png": 30,
        "Square44x44Logo.png": 44,
        "Square71x71Logo.png": 71,
        "Square89x89Logo.png": 89,
        "Square107x107Logo.png": 107,
        "Square142x142Logo.png": 142,
        "Square150x150Logo.png": 150,
        "Square284x284Logo.png": 284,
        "Square310x310Logo.png": 310,
        "StoreLogo.png": 50,
    }
    for name, size in ms_store.items():
        save(master.resize((size, size), Image.LANCZOS), os.path.join(icons, name))

    # ICO with every size Windows asks for
    ico_path = os.path.join(icons, "icon.ico")
    master.save(
        ico_path,
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    print("wrote", os.path.relpath(ico_path, ROOT))

    # NSIS / WiX bitmaps keep their dimensions, just re-paint them
    banner = Image.new("RGBA", (493, 58), ACCENT)
    banner.alpha_composite(master.resize((52, 52), Image.LANCZOS), (8, 3))
    banner.convert("RGB").save(os.path.join(icons, "banner.bmp"), "BMP")

    sidebar = Image.new("RGBA", (164, 314), ACCENT)
    sidebar.alpha_composite(master.resize((120, 120), Image.LANCZOS), (22, 80))
    sidebar.convert("RGB").save(os.path.join(icons, "sidebar.bmp"), "BMP")

    header = Image.new("RGBA", (150, 57), ACCENT)
    header.alpha_composite(master.resize((48, 48), Image.LANCZOS), (8, 4))
    header.convert("RGB").save(os.path.join(icons, "header.bmp"), "BMP")

    dialog = Image.new("RGBA", (493, 312), CREAM)
    dialog.alpha_composite(master.resize((96, 96), Image.LANCZOS), (198, 24))
    dialog.convert("RGB").save(os.path.join(icons, "dialog.bmp"), "BMP")
    print("wrote installer bitmaps")

    # ---- Android launcher icons ----
    res = os.path.join(ROOT, "android", "app", "src", "main", "res")
    densities = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
    fg_densities = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}

    for dens, size in densities.items():
        legacy = master.resize((size, size), Image.LANCZOS)
        legacy.putalpha(rounded_mask(size))
        save(legacy, os.path.join(res, f"mipmap-{dens}", "ic_launcher.png"))

        legacy_round = master.resize((size, size), Image.LANCZOS)
        legacy_round.putalpha(circle_mask(size))
        save(legacy_round, os.path.join(res, f"mipmap-{dens}", "ic_launcher_round.png"))

    for dens, size in fg_densities.items():
        # Adaptive foreground: mark drawn at 66% so the mask never clips it.
        fg = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        glyph = draw_mark(size, padding=0.17, rounded=False)
        fg.alpha_composite(glyph)
        save(fg, os.path.join(res, f"drawable-{dens}", "ic_launcher_foreground.png"))

    # Splash keeps the brand colour
    for dens, size in (("drawable", 512), ("drawable-land", 512), ("drawable-port", 512)):
        splash = Image.new("RGBA", (size, size), ACCENT)
        splash.alpha_composite(master.resize((size // 2, size // 2), Image.LANCZOS), (size // 4, size // 4))
        save(splash, os.path.join(res, dens, "splash.png"))


if __name__ == "__main__":
    main()
