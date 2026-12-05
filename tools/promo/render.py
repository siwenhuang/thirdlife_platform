"""把 promo.html 的各個版面輸出成 PNG。

用法：python3 tools/promo/render.py
輸出：site/assets/promo/<名稱>.png
需要：pip install playwright（使用系統的 Chrome）
"""
import pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / "tools" / "promo" / "promo.html"
OUT = ROOT / "site" / "assets" / "promo"

VARIANTS = {
    "og": (1200, 630),     # 分享預覽圖
    "kv": (1920, 1080),    # 官網主視覺
    "sq1": (1080, 1080),   # 社群方圖：三條規則
    "sq2": (1080, 1080),   # 社群方圖：門的另一邊
    "sq3": (1080, 1080),   # 社群方圖：首發世界
    "devlog1": (1080, 1080),  # 刀劍神遊開發日誌 #1
}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        for name, (w, h) in VARIANTS.items():
            page = browser.new_page(viewport={"width": w, "height": h})
            page.goto(f"{SRC.as_uri()}#{name}")
            page.wait_for_timeout(300)
            page.screenshot(path=str(OUT / f"{name}.png"))
            page.close()
            print("ok", name)
        browser.close()


if __name__ == "__main__":
    main()
