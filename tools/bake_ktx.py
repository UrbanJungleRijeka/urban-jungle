"""TRIAL: pictures of the phone as compressed textures (ASTC for phones). python -B tools/bake_ktx.py <ktx.exe>  ->  public/ktx/
The size is the one a phone has now (core/small.js, tools/bake_flora/small.mjs). Mip maps are made here, as the graphics card makes them:
the mean of 2 x 2, colours of sRGB pictures in linear light. The leaves keep the levels of their own atlas. Ready-made for the card: nothing is converted in the page.
A file: gzip of width, height, layers, levels (uint32) and the blocks of all levels, biggest first."""
import gzip, math, pathlib, re, struct, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
KTX, ROOT = sys.argv[1], pathlib.Path(__file__).resolve().parent.parent
T, D, OUT = ROOT / 'public/textures', ROOT / 'public/data', ROOT / 'public/ktx'; PC = ROOT / '.shots/ktx'
lin = np.where(np.arange(256) / 255 < .04045, np.arange(256) / 255 / 12.92, ((np.arange(256) / 255 + .055) / 1.055) ** 2.4)
back = lambda v: 255 * np.where(v < .0031308, v * 12.92, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - .055)
def half(a, srgb):
    f = a.astype(np.float64)
    if srgb: f[..., :3] = lin[a[..., :3]]
    h, w = max(1, a.shape[0] // 2), max(1, a.shape[1] // 2)
    if a.shape[0] > 1: f = (f[0:h * 2:2] + f[1:h * 2:2]) / 2
    if a.shape[1] > 1: f = (f[:, 0:w * 2:2] + f[:, 1:w * 2:2]) / 2
    if srgb: f[..., :3] = back(f[..., :3])
    return np.clip(f + .5, 0, 255).astype(np.uint8)
def chain(a, srgb):
    o = [a]
    while max(o[-1].shape[:2]) > 1: o.append(half(o[-1], srgb))
    return o
load = lambda f: np.asarray(Image.open(f).convert('RGBA'))
def stack(name, n):                                      # layers one below the other
    a = load(T / f'{name}_low.webp'); h = a.shape[0] // n
    L = [chain(a[i * h:(i + 1) * h], False) for i in range(n)]
    return [[l[k] for l in L] for k in range(len(L[0]))]
def leaves(size):                                        # props/flora/data.js, cut()
    a, c, n = load(D / 'flora_leaf_a.webp'), load(D / 'flora_leaf_c.webp').copy(), load(D / 'flora_leaf_n.webp'); c[..., 3] = a[..., 0]
    def cut(img, k, top):
        W, H, j = 4096 >> top, 3072 >> top, k - top; x, y = (W - (W >> (j - 1)), H) if j else (0, 0)
        return img[y:y + (3072 >> k), x:x + (4096 >> k)]
    return [[cut(c, k, 0)] for k in range(size, 9)], [[cut(n, k, 1)] for k in range(size, 9)]
def raw(f):                                              # KTX2 -> the bytes of its levels, biggest first
    b = pathlib.Path(f).read_bytes(); n = struct.unpack_from('<I', b, 40)[0]; assert struct.unpack_from('<I', b, 44)[0] == 0
    return b''.join(b[o:o + l] for o, l, _ in (struct.unpack_from('<QQQ', b, 80 + 24 * i) for i in range(n)))
def write(name, levels, srgb):                           # .astc: phones. .bc7: a PC, only to look at the same picture there
    with tempfile.TemporaryDirectory() as t:
        files, n = [], len(levels[0]); h, w = levels[0][0].shape[:2]; tail = 'SRGB' if srgb else 'UNORM'
        for k, L in enumerate(levels):
            for i, a in enumerate(L): f = f'{t}/{k:02d}_{i:02d}.png'; Image.fromarray(np.ascontiguousarray(a), 'RGBA').save(f, compress_level=1); files.append(f)
        common = ['--assign-tf', 'srgb' if srgb else 'linear', '--levels', str(len(levels)), *(['--layers', str(n)] if n > 1 else [])]
        def make(out, *how): return subprocess.run([KTX, 'create', *common, *how, *files, out], check=True, capture_output=True, text=True).stdout
        psnr = make(f'{t}/a.ktx2', '--format', f'ASTC_4x4_{tail}_BLOCK', '--astc-quality', 'thorough', '--compare-psnr')
        make(f'{t}/u.ktx2', '--format', f'R8G8B8A8_{tail}', '--encode', 'uastc', '--uastc-quality', '3'); subprocess.run([KTX, 'transcode', '--target', 'bc7', f'{t}/u.ktx2', f'{t}/b.ktx2'], check=True)
        size = {}
        for q, f in (('astc', 'a'), ('bc7', 'b')):
            d = raw(f'{t}/{f}.ktx2'); want = sum(math.ceil(l[0].shape[0] / 4) * math.ceil(l[0].shape[1] / 4) * 16 * n for l in levels); assert len(d) == want, (name, q, len(d), want)
            z = gzip.compress(struct.pack('<4I', w, h, n, len(levels)) + d, 9, mtime=0); ((OUT if q == 'astc' else PC) / f'{name}.{q}.bin').write_bytes(z); size[q] = len(z)
        print(f'{name:18s} {w}x{h}x{n} levels {len(levels):2d}  on the card {want / 2 ** 20:5.2f} MB (plain {want / 2 ** 18:5.2f})  file {size["astc"] / 1e3:5.0f} kB  PSNR {min(float(v) for v in re.findall("Level 0(?: Layer [0-9]+)?: PSNR: ([0-9.]+)", " ".join(psnr.split()))):.1f}', flush=True)
OUT.mkdir(exist_ok=True); PC.mkdir(parents=True, exist_ok=True); jobs = []
for f in [*OUT.glob('*.bin'), *PC.glob('*.bin')]: f.unlink()
def layers(a, n, srgb):                                  # finished layers, one below the other
    h = a.shape[0] // n; L = [chain(a[i * h:(i + 1) * h], srgb) for i in range(n)]; return [[l[k] for l in L] for k in range(len(L[0]))]
for n, l in (('facade_2kc', 3), ('facade_2kn', 3), ('facade_matc', 10), ('facade_matn', 10), ('facade_rooms', 34)): jobs.append((n, stack(n, l)[1:], False))
for n in ('facade_display', 'facade_decals'):            # cut out: colours times alpha, as the browser sends them (buildings/atlas.js)
    a = load(T / f'{n}_low.webp')[::-1].copy(); a[..., :3] = np.round(a[..., :3] * (a[..., 3:] / 255.)); jobs.append((n, [[x] for x in chain(a, False)[1:]], False))
# upside down: compressed pictures cannot be turned while they are sent. QUARTER: what expansion/share.js makes smaller once more
SETS = {'concrete': 'diff nor rough', 'stone_wall': 'diff nor rough', 'plaster': 'diff nor rough', 'roof_tiles': 'diff nor rough', 'rock': 'diff nor rough', 'grass': 'diff nor', 'gravel': 'diff nor', 'asphalt': 'diff nor rough',
        'roof_metal': 'diff', 'plaster_worn': 'diff', 'pavers': 'diff', 'brick': 'diff', 'planks': 'diff', 'asphalt_worn': 'diff', 'concrete_floor': 'diff', 'fabric': 'nor'}
QUARTER = {'pavers_diff', 'brick_diff', 'planks_diff', 'asphalt_worn_diff', 'concrete_floor_diff', 'asphalt_rough'}
for n, parts in SETS.items():
    for part in parts.split():
        k = f'{n}_{part}'; im = Image.open(T / f'{k}.jpg').convert('RGBA'); im = im if im.size == (1024, 1024) else im.resize((1024, 1024), Image.LANCZOS)   # the fabric is 2 rows short; blocks need a multiple of 4
        jobs.append((k, [[x] for x in chain(np.asarray(im)[::-1], part == 'diff')[2 if k in QUARTER else 1:]], part == 'diff'))
jobs.append(('street_craze', [[x] for x in chain(load(T / 'street_craze.webp')[::-1], False)[1:]], False))
# the road surface (streets/packtex.js) stays plain: compressed, it lost its fine grain in low sun (PSNR 26)
for q, srgb in (('c', True), ('n', False)): jobs.append((f'bark_{q}', layers(load(D / f'flora_bark_{q}_s.webp'), 7, srgb), srgb))
c, n = leaves(2); jobs += [('leaf_c', c, True), ('leaf_n', n, False)]
with ThreadPoolExecutor(6) as P:
    for r in [P.submit(write, *j) for j in jobs]: r.result()
