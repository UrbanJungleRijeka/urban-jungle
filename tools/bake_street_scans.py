# python tools/bake_street_scans.py [download folder]  -> public/textures/street_scan_*.webp, street_tint.webp, street_craze.webp
# Scanned ground surfaces (all CC0), packed for streets/packtex.js. Downloads the 2k originals into the folder (default: a temporary one), keeps nothing else.
#   fresh asphalt  Poly Haven "asphalt_pit_lane" (2.0 m)      old asphalt  ambientCG "Asphalt031" (taken as 1.6 m)
#   limestone      Poly Haven "rough_concrete" (2.0 m)        granite      ambientCG "Granite001A" (taken as 0.9 m), relief of the limestone
# street_scan_<n>: grey, 4096 x 2048: tone 2048 (0.4 = mean) | normal x, normal y / roughness, height (1024 each). street_tint: colour divided by tone, 4 x 512. street_craze: distance to crazing cracks.
import io, json, os, sys, tempfile, urllib.request, zipfile
import numpy as np
from PIL import Image
D = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp(); UA = {'User-Agent': 'texture-fetch/1.0'}
def get(url, f):
    p = os.path.join(D, f)
    if not os.path.exists(p): open(p, 'wb').write(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120).read())
    return p
def poly(slug):
    j = None; out = {}
    for m, k in (('Diffuse', 'c'), ('nor_gl', 'n'), ('Rough', 'r'), ('Displacement', 'h')):
        f = f'{slug}_{m}.jpg'
        if not os.path.exists(os.path.join(D, f)): j = j or json.loads(urllib.request.urlopen(urllib.request.Request(f'https://api.polyhaven.com/files/{slug}', headers=UA), timeout=60).read()); get(j[m]['2k']['jpg']['url'], f)
        out[k] = Image.open(os.path.join(D, f)).convert('RGB')
    return out
def acg(name):
    z = zipfile.ZipFile(get(f'https://ambientcg.com/get?file={name}_2K-JPG.zip', f'{name}.zip')); rd = lambda s: Image.open(io.BytesIO(z.read(f'{name}_2K-JPG_{s}.jpg'))).convert('RGB')
    return {'c': rd('Color'), 'n': rd('NormalGL'), 'r': rd('Roughness'), 'h': rd('Displacement')}
lin = lambda im: (lambda v: np.where(v < 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4))(np.asarray(im, np.float32) / 255)
def blur(a, s): # wrapping gaussian
    f = np.fft.rfft2(a, axes=(0, 1)); y = np.fft.fftfreq(a.shape[0])[:, None]; x = np.fft.rfftfreq(a.shape[1])[None]; g = np.exp(-2 * (np.pi * s) ** 2 * (x * x + y * y)); return np.fft.irfft2(f * g, a.shape, axes=(0, 1))
fit = lambda im, n: im if im.size == (n, n) else im.resize((n, n), Image.LANCZOS)
to = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), 'L')
pit, old, rock, gra = poly('asphalt_pit_lane'), acg('Asphalt031'), poly('rough_concrete'), acg('Granite001A'); tints = []; total = 0
for i, (t, rel, flat) in enumerate(((pit, pit, 0.75), (old, old, 0.8), (rock, rock, 0.7), (gra, rock, 0.6))):
    c = lin(fit(t['c'], 2048)); Y = c @ np.array([0.3, 0.59, 0.11], np.float32); base = blur(Y, 170); tone = Y / Y.mean() * (Y.mean() / base) ** flat; tone /= tone.mean() # large blotches would show as a repeat: mostly taken out
    n = np.asarray(fit(rel['n'], 1024), np.float32) / 255; r = np.asarray(fit(rel['r'], 1024).convert('L'), np.float32) / 255; h = np.asarray(fit(rel['h'], 1024).convert('L'), np.float32) / 255; h = h - blur(h, 60); h = 0.5 + h / (h.std() * 6)
    r = (r - r.mean()) / (r.std() * 6 + 1e-6) + 0.5
    im = Image.new('L', (4096, 2048)); im.paste(to(tone * 0.4), (0, 0)); im.paste(to(n[..., 0]), (2048, 0)); im.paste(to(n[..., 1]), (3072, 0)); im.paste(to(r), (2048, 1024)); im.paste(to(h), (3072, 1024))
    if i == 3: im = im.resize((2048, 1024), Image.LANCZOS) # granite: crystals of 5 mm, 1k is enough
    f = f'public/textures/street_scan_{i}.webp'; im.convert('RGB').save(f, quality=[34, 30, 32, 48][i], method=6); s = os.path.getsize(f); total += s; print(f, s)
    k = c / np.maximum(Y, 0.004)[..., None]; k = np.stack([blur(k[..., q], 1.5) for q in range(3)], -1); k = k[::4, ::4]; tints.append(np.clip(k / k.mean((0, 1)) * 0.5, 0, 1) if i != 3 else np.clip(k * 0.5, 0, 1)); print('  mean tint', k.mean((0, 1)))
Image.fromarray((np.hstack(tints) * 255).astype(np.uint8)).save('public/textures/street_tint.webp', quality=82, method=6)
# crazing: own procedural cells, 6 m per tile, 0 .. 35 mm from the nearest crack
N = 1024; R = np.random.default_rng(51); Yy, Xx = np.mgrid[0:N, 0:N] / N; q = 38; px, py = R.random((q, q)) * 0.9 + 0.05, R.random((q, q)) * 0.9 + 0.05
w = [blur(R.standard_normal((N, N)), 9) for _ in range(2)]; x, y = [(v + g / g.std() * 0.004) * q for v, g in zip((Xx, Yy), w)]; I, J = np.floor(x).astype(int), np.floor(y).astype(int); f1 = np.full((N, N), 9.0); vx = np.zeros((N, N)); vy = vx.copy(); C = []
for b in (-1, 0, 1):
    for a in (-1, 0, 1): rx, ry = I + a + px[(J + b) % q, (I + a) % q] - x, J + b + py[(J + b) % q, (I + a) % q] - y; d = np.hypot(rx, ry); C.append((rx, ry)); m = d < f1; f1 = np.where(m, d, f1); vx = np.where(m, rx, vx); vy = np.where(m, ry, vy)
e = np.full((N, N), 9.0)
for rx, ry in C: dx, dy = rx - vx, ry - vy; l = np.hypot(dx, dy); ok = l > 1e-5; e = np.where(ok, np.minimum(e, ((rx + vx) * dx + (ry + vy) * dy) / 2 / np.where(ok, l, 1)), e)
to(e / q * 6 / 0.035).convert('RGB').save('public/textures/street_craze.webp', quality=80, method=6)
for f in ('street_tint', 'street_craze'): total += os.path.getsize(f'public/textures/{f}.webp')
print('total', total)
