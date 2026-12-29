"""Renders NightShift's logo and icon from logo.html and icon.html (needs Playwright, Chrome and Pillow).
Run from this folder: python3 render.py. The font is the launcher's own Unbounded (OFL, launcher/src/fonts)."""
import pathlib, shutil
from PIL import Image
from playwright.sync_api import sync_playwright

here = pathlib.Path(__file__).resolve().parent
launcher = here.parents[2] / 'launcher'
shutil.copy(launcher / 'src/fonts/unbounded-latin.woff2', here / 'unbounded-latin.woff2')
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--allow-file-access-from-files'])
    page = browser.new_page(viewport={'width': 1400, 'height': 700}, device_scale_factor=1)
    for name, sel in (('logo', '#logo'), ('icon', '#icon')):
        page.goto((here / f'{name}.html').as_uri())
        page.wait_for_timeout(700)
        page.locator(sel).screenshot(path=str(here / f'{name}.png'), omit_background=True)
    browser.close()
(here / 'unbounded-latin.woff2').unlink()
shutil.copy(here / 'logo.png', launcher / 'src/assets/nightshift-logo.png')
icon = Image.open(here / 'icon.png').convert('RGBA')
icon.save(launcher / 'src-tauri/icons/icon.ico', sizes=[(s, s) for s in (16, 24, 32, 48, 64, 128, 256)])
print('logo', Image.open(here / 'logo.png').size, 'icon', icon.size)
