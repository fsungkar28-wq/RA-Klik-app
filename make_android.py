"""Menyesuaikan project Android hasil `npx cap add android`:
ikon launcher, splash, signing tetap, versi otomatis, izin kamera."""
import os, shutil
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, 'android/app/src/main/res') + '/'

src = Image.open(os.path.join(ROOT, 'resources/icon.png')).convert('RGB')
TOP, BOT = (7, 11, 46), (50, 64, 184)   # splash biru galaksi

def full(size):
    return src.resize((size, size), Image.LANCZOS)

def masked(size, shape):
    s4 = size * 4
    m = Image.new('L', (s4, s4), 0); d = ImageDraw.Draw(m)
    if shape == 'round': d.ellipse((0, 0, s4 - 1, s4 - 1), fill=255)
    else: d.rounded_rectangle((0, 0, s4 - 1, s4 - 1), radius=int(s4 * 0.22), fill=255)
    o = Image.new('RGBA', (s4, s4), (0, 0, 0, 0)); o.paste(full(s4), (0, 0), m)
    return o.resize((size, size), Image.LANCZOS)

for d, m in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    p = RES + f'mipmap-{d}/'
    os.makedirs(p, exist_ok=True)
    full(int(108 * m)).save(p + 'ic_launcher_foreground.png')   # logo berada di zona aman tengah
    masked(int(48 * m), 'square').save(p + 'ic_launcher.png')
    masked(int(48 * m), 'round').save(p + 'ic_launcher_round.png')

# logo tanpa latar merah (alpha dari warna putih/kuning) untuk splash
crop = src.crop((200, 280, 824, 744)).convert('RGBA')
px = crop.load()
for y in range(crop.height):
    for x in range(crop.width):
        r, g, b, _ = px[x, y]
        px[x, y] = (r, g, b, max(0, min(255, int((g - 60) * 255 / 110))))

for root, _, files in os.walk(RES):
    if 'splash.png' in files:
        p = os.path.join(root, 'splash.png'); w, h = Image.open(p).size
        c = Image.new('RGB', (w, h))
        dr = ImageDraw.Draw(c)
        for y in range(h):
            k = y / max(h - 1, 1)
            dr.line([(0, y), (w, y)], fill=tuple(int(TOP[i] + (BOT[i] - TOP[i]) * k) for i in range(3)))
        sz = int(min(w, h) * 0.45); lg = crop.resize((sz, int(sz * crop.height / crop.width)), Image.LANCZOS)
        c.paste(lg, ((w - lg.width) // 2, (h - lg.height) // 2), lg); c.save(p)

os.makedirs(RES + 'values', exist_ok=True)
open(RES + 'values/ic_launcher_background.xml', 'w').write(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
    '    <color name="ic_launcher_background">#D4142A</color>\n</resources>\n')
for f in ['drawable-v24/ic_launcher_foreground.xml', 'drawable/ic_launcher_background.xml']:
    if os.path.exists(RES + f): os.remove(RES + f)

# signing tetap + versi otomatis
shutil.copy(os.path.join(ROOT, 'resources/zaklik.keystore'), os.path.join(ROOT, 'android/app/zaklik.keystore'))
g = os.path.join(ROOT, 'android/app/build.gradle')
s = open(g).read()
if 'signingConfigs' not in s:
    s = s.replace('versionCode 1', 'versionCode zkVersionCode')
    s = s.replace('versionName "1.0"', 'versionName zkVersionName')
    s = s.replace('android {\n',
        'def zkVersionCode = (project.findProperty("appVersionCode") ?: "1").toString().toInteger()\n'
        'def zkVersionName = (project.findProperty("appVersionName") ?: "1.0").toString()\n\n'
        'android {\n    signingConfigs {\n        release {\n'
        '            storeFile file("zaklik.keystore")\n            storePassword "a9a0186e0a3a4008a8c7cb19"\n'
        '            keyAlias "zaklik"\n            keyPassword "a9a0186e0a3a4008a8c7cb19"\n        }\n    }\n', 1)
    s = s.replace("        release {\n            minifyEnabled false",
        "        release {\n            signingConfig signingConfigs.release\n            minifyEnabled false")
    open(g, 'w').write(s)
mf = os.path.join(ROOT, 'android/app/src/main/AndroidManifest.xml')
x = open(mf).read()
if 'android.permission.CAMERA' not in x:
    x = x.replace('</manifest>', '    <uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>')
    open(mf, 'w').write(x)
print('OK: android project disesuaikan')
