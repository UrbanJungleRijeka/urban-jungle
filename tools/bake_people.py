"""Pictures of the people (after bake_people.mjs): python -B tools/bake_people.py <folder with mid/> [<ktx.exe>]
One picture per person: body, head and hair side by side, as bake_people.mjs lays them out. public/data/people_c.bin (colours, 1024) and people_n.bin (folds of the cloth, and where cloth is, 512): the .webp files one after the other
behind a list of their lengths. With ktx.exe also public/ktx/people.astc.bin for phones (512, fewer people), as bake_ktx.py makes them."""
import io, json, pathlib, struct, subprocess, sys
import numpy as np
from PIL import Image, ImageFilter
SRC, ROOT = pathlib.Path(sys.argv[1]) / 'mid', pathlib.Path(__file__).resolve().parent.parent
WHO = json.loads(subprocess.run(['node', str(ROOT / 'tools/bake_people.mjs'), str(SRC.parent), 'names'], capture_output=True, text=True, check=True).stdout)
PLACE = {'body': (0, 0, 1, .65625), 'head': (0, .65625, .59375, .34375), 'opacity': (.59375, .65625, .40625, .34375)}
def images(name):
    b = (SRC / f'{name}.mid.glb').read_bytes(); n = struct.unpack_from('<I', b, 12)[0]; j = json.loads(b[20:20 + n]); bin_ = b[28 + n:]; o = {}
    for m in j['materials']:
        if 'glasses' in m['name']: continue
        k = next(k for k in ('opacity', 'head', 'body') if k in m['name'])
        for what, t in (('c', m['pbrMetallicRoughness'].get('baseColorTexture')), ('n', m.get('normalTexture'))):
            if t is None: continue
            x = j['textures'][t['index']]; i = j['images'][x['extensions']['EXT_texture_webp']['source'] if 'extensions' in x else x['source']]; v = j['bufferViews'][i['bufferView']]; o[k, what] = Image.open(io.BytesIO(bin_[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]))
    return o
def spread(im):                                          # colour under the holes between the hairs: the mean of what is around, so that nothing turns dark far away
    a = np.asarray(im.convert('RGBA')).astype(np.float32); w = a[..., 3:] / 255; c = a[..., :3] * w; out, got = a[..., :3].copy() * (w > .5), w > .5
    for r in (2, 6, 18, 60):
        B = lambda x: np.asarray(Image.fromarray(np.clip(x, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32)
        q, k = B(c), B(np.repeat(w * 255, 3, 2)) / 255; v = np.where(k > .02, q / np.maximum(k, .02), 0); out = np.where(got, out, v); got = got | (k[..., :1] > .02)
    mean = c.sum((0, 1)) / max(w.sum(), 1); out = np.where(got, out, mean); return Image.fromarray(np.dstack([np.clip(out, 0, 255), a[..., 3]]).astype(np.uint8), 'RGBA')
def lay(o, what, size):
    im = Image.new('RGBA' if what == 'c' else 'RGB', (size, size), (90, 70, 60, 255) if what == 'c' else (128, 128, 0))
    for k, (x, y, w, h) in PLACE.items():
        if (k, what) not in o: continue
        p = o[k, what]; p = spread(p) if k == 'opacity' else p.convert('RGBA' if what == 'c' else 'RGB'); p = p.resize((round(w * size), round(h * size)), Image.LANCZOS)
        if what == 'n':                                  # third channel: how sure it is cloth and not skin (the colour of the face decides)
            c = np.asarray(o[k, 'c'].convert('RGB').resize(p.size, Image.LANCZOS)).astype(np.float32) / 255; a = np.asarray(p).copy()
            if k == 'body':
                f = np.asarray(o['head', 'c'].convert('RGB').resize((64, 64), Image.LANCZOS)).astype(np.float32)[20:44, 20:44].reshape(-1, 3) / 255; f = np.median(f, 0); u = lambda v: v / np.maximum(v.sum(-1, keepdims=True), .05); d = np.linalg.norm(u(c) - u(f), axis=-1); lum = c.mean(-1) / max(f.mean(), .05)
                a[..., 2] = np.clip(255 * np.maximum((d - .035) / .03, np.maximum((.28 - lum) / .1, (lum - 1.75) / .1)), 0, 255)
            else: a[..., 2] = 0
            p = Image.fromarray(a)
        im.paste(p, (round(x * size), round(y * size)))
    return im
def join(name, L, q):
    f = []
    for im in L: s = io.BytesIO(); im.save(s, 'webp', quality=q, method=6, alpha_quality=90); f.append(s.getvalue())
    (ROOT / 'public/data' / name).write_bytes(struct.pack(f'<{len(f) + 1}I', len(f), *map(len, f)) + b''.join(f)); print(name, len(f), round(sum(map(len, f)) / 1e6, 2), 'MB')
I = [images(n) for n, _ in WHO]; C = [lay(o, 'c', 1024) for o in I]; join('people_c.bin', C, 80); join('people_n.bin', [lay(o, 'n', 512) for o in I], 82)
sheet = Image.new('RGB', (9 * 200, 5 * 200)); [sheet.paste(im.convert('RGB').resize((200, 200)), (i % 9 * 200, i // 9 * 200)) for i, im in enumerate(C)]; sheet.save(ROOT / '.shots/life/rb/atlas.jpg', quality=85)
if len(sys.argv) > 2:
    src = (ROOT / 'tools/bake_ktx.py').read_text(encoding='utf8').split('OUT.mkdir(')[0]; g = {'__file__': str(ROOT / 'tools/bake_ktx.py'), '__name__': 'ktx'}; sys.argv[1] = sys.argv[2]; exec(compile(src, 'bake_ktx.py', 'exec'), g)
    P = [g['chain'](np.asarray(im.resize((512, 512), Image.LANCZOS)), True) for im, (_, s) in zip(C, WHO) if s]; g['write']('people', [[l[k] for l in P] for k in range(len(P[0]))], True)
