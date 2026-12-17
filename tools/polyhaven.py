"""Photo textures and skies for the maps, from Poly Haven (CC0, https://polyhaven.com).

Needs network access to api.polyhaven.com and dl.polyhaven.org (cloud environment "vier-bruder").
    python3 polyhaven.py <game dir>            e.g. /home/user/vier-bruder
    python3 polyhaven.py <game dir> --list     only print which assets it would use

Writes, inside the game dir:
  maps/tex/<kind>.jpg + <kind>_n.jpg   same names world.js already loads (colour + OpenGL normal map).
                                        Each colour map is scaled to the mean colour of the texture it replaces,
                                        so the per-prop tints and the bright gamma-space lighting stay calibrated.
  maps/sky/<map>.jpg                    2048x1024 equirectangular sky, tone mapped from a 2k HDRI, turned so the
                                        HDRI's sun sits at the map's sun azimuth; below the horizon fades to fog.
  maps/photo.js                         window.VB_PHOTO = {tile: {kind: metres}, sky: {map: {src, fog, sun}}}
  maps/CREDITS-polyhaven.txt            which assets were used.
A kind with no good match keeps its procedural texture (maptex.py). Pick other assets by editing TEX / SKY.
"""
import json, os, subprocess, sys, tempfile, math
import numpy as np
from PIL import Image

API = 'https://api.polyhaven.com'
UA = 'vier-bruder-asset-script/1.0'

# kind -> (preferred ids in order, fallback keywords matched against id/name/tags, output size, default tile metres)
TEX = {
    'sand':       (['aerial_beach_01', 'coast_sand_01', 'sand_01', 'aerial_sand'], ['sand'], 1024, 3.0),
    'dirt':       (['dry_ground_rocks', 'rocky_trail', 'aerial_rocks_02', 'gravelly_sand', 'brown_mud_rocks_01'], ['dry ground', 'gravel', 'dirt'], 1024, 3.0),
    'snowground': (['snow_02', 'snow_field_aerial', 'snow_03', 'snow_01'], ['snow'], 1024, 3.0),
    'snow':       (['snow_03', 'snow_02', 'snow_01'], ['snow'], 512, 2.0),
    'concrete':   (['concrete_wall_008', 'concrete_wall_004', 'concrete_floor_02', 'concrete_wall_003'], ['concrete wall', 'concrete'], 512, 2.5),
    'brick':      (['red_brick_03', 'red_brick_wall', 'brick_wall_001', 'red_bricks_04'], ['red brick', 'brick'], 512, 2.0),
    'wood':       (['wood_planks', 'wood_planks_grey', 'plank_flooring', 'weathered_planks'], ['planks'], 512, 2.0),
    'metal':      (['metal_plate', 'rusty_metal_02', 'painted_metal_shutter', 'metal_plate_02'], ['metal plate', 'painted metal'], 512, 2.0),
    'container':  (['corrugated_iron', 'corrugated_iron_02', 'container_side', 'rusty_corrugated_iron'], ['corrugated'], 512, 2.0),
    'burlap':     (['jute_fabric', 'burlap', 'hessian_fabric', 'sack_cloth'], ['burlap', 'jute', 'hessian', 'sackcloth'], 512, 0.8),
    'bark':       (['pine_bark', 'bark_brown_02', 'bark_willow', 'bark_brown_01'], ['pine bark', 'bark'], 512, 1.2),
}
# map -> (preferred HDRI ids, fallback tags, target median sky brightness 0..1)
SKY = {
    'dust':  (['kloofendal_43d_clear_puresky', 'kloofendal_48d_partly_cloudy_puresky', 'qwantani_puresky', 'kloofendal_28d_misty_puresky'], ['clear', 'sunny'], 0.62),
    'ruins': (['the_sky_is_on_fire', 'kiara_1_dawn', 'venice_sunset', 'spruit_sunrise'], ['sunset'], 0.42),
    'frost': (['kloppenheim_02_puresky', 'overcast_soil_puresky', 'snowy_field', 'kloofendal_overcast_puresky'], ['overcast'], 0.68),
}
SUN = {'dust': [30, 60, 20], 'ruins': [-40, 30, -60], 'frost': [20, 50, -40]}   # content.js sun positions


def get(url, out=None):
    args = ['curl', '-sSfL', '--retry', '3', '-A', UA, url]
    if out: subprocess.run(args + ['-o', out], check=True); return out
    return subprocess.run(args, check=True, capture_output=True).stdout


def api(path): return json.loads(get(API + path))


def pick(cat, prefs, keys, kind):
    for p in prefs:
        if p in cat: return p
    def text(i, a): return ' '.join([i, a.get('name', '')] + a.get('tags', []) + a.get('categories', [])).lower().replace('_', ' ')
    hits = [(a.get('download_count', 0), i) for i, a in cat.items() if any(k in text(i, a) for k in keys)]
    if not hits: print(f'  {kind}: no match, keeping procedural'); return None
    return max(hits)[1]


def best_url(files, key, res_order, fmt):
    d = files.get(key) or {}
    for r in res_order:
        if r in d and fmt in d[r]: return d[r][fmt]['url']
    return None


def load_rgb(path, size):
    im = Image.open(path).convert('RGB')
    return im.resize((size, size), Image.LANCZOS) if im.size != (size, size) else im


def match_mean(im, ref_path):
    if not os.path.exists(ref_path): return im
    a = np.asarray(im, float) / 255; ref = np.asarray(Image.open(ref_path).convert('RGB'), float).reshape(-1, 3).mean(0) / 255
    a = a * (ref / np.maximum(a.reshape(-1, 3).mean(0), 1e-3))
    a = np.where(a > 0.85, 0.85 + (1 - np.exp(-(a - 0.85) * 4)) * 0.15, a)   # soft clip instead of burning out highlights
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))


def read_hdr(path):
    """Radiance .hdr (RGBE, new-style RLE) -> float32 HxWx3"""
    with open(path, 'rb') as f: data = f.read()
    hdr_end = data.index(b'\n\n') + 2
    line_end = data.index(b'\n', hdr_end)
    dims = data[hdr_end:line_end].split(); H, W = int(dims[1]), int(dims[3])
    pos = line_end + 1; img = np.zeros((H, W, 4), np.uint8); buf = np.frombuffer(data, np.uint8)
    for y in range(H):
        if buf[pos] == 2 and buf[pos + 1] == 2:
            pos += 4
            for c in range(4):
                x = 0
                while x < W:
                    n = int(buf[pos]); pos += 1
                    if n > 128: n -= 128; img[y, x:x + n, c] = buf[pos]; pos += 1
                    else: img[y, x:x + n, c] = buf[pos:pos + n]; pos += n
                    x += n
        else:
            img[y] = buf[pos:pos + W * 4].reshape(W, 4); pos += W * 4
    e = img[..., 3].astype(np.int32)
    return (img[..., :3].astype(np.float32) * np.ldexp(1.0, e - 136)[..., None]).astype(np.float32)


def aces(x):
    a, b, c, d, e = 2.51, 0.03, 2.43, 0.59, 0.14
    return np.clip((x * (a * x + b)) / (x * (c * x + d) + e), 0, 1)


def make_sky(hdr, map_id, target):
    W, H = 2048, 1024   # resize per channel as float images
    ch = [np.asarray(Image.fromarray(hdr[..., c]).resize((W, H), Image.BILINEAR)) for c in range(3)]
    x = np.stack(ch, -1)
    lum = x @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    up = lum[: H // 2]
    # sun: brightest spot in the upper half, if it really stands out
    yy, xx = np.unravel_index(np.argmax(up), up.shape)
    sun = None
    if up[yy, xx] > 20 * np.median(up):
        phi_s = ((xx + 0.5) / W - 0.5) * 2 * math.pi
        sx, sy, sz = SUN[map_id]; phi_m = math.atan2(sz, sx)
        shift = int(round((phi_m - phi_s) / (2 * math.pi) * W)) % W
        x = np.roll(x, shift, 1); lum = np.roll(lum, shift, 1)
        elev = (0.5 - (yy + 0.5) / H) * 180
        sun = round(elev, 1)
    # exposure: median of the sky (sun and disc excluded by the median) lands on the target after the curve
    med = float(np.median(lum[: H // 2]))
    lo, hi = 1e-4, 1e4
    for _ in range(60):
        k = math.sqrt(lo * hi)
        v = aces(np.array([med * k]))[0] ** (1 / 2.2)
        lo, hi = (k, hi) if v < target else (lo, k)
    out = aces(x * k) ** (1 / 2.2)
    # horizon colour -> fog; below the horizon fade to it (the map's ground and backdrop cover that part)
    band = out[int(H * 0.47):int(H * 0.5)].reshape(-1, 3)
    fog = np.median(band, 0)
    v = (np.arange(H) + 0.5) / H
    f = np.clip((v - 0.505) / 0.04, 0, 1)[:, None, None]
    out = out * (1 - f) + fog[None, None, :] * f
    img = Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8))
    return img, '#%02x%02x%02x' % tuple(int(c * 255 + 0.5) for c in fog), sun


def main():
    game = sys.argv[1]; only_list = '--list' in sys.argv
    tex_dir = os.path.join(game, 'maps/tex'); sky_dir = os.path.join(game, 'maps/sky'); os.makedirs(sky_dir, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix='ph_')
    textures = api('/assets?t=textures'); hdris = api('/assets?t=hdris')
    photo = {'tile': {}, 'sky': {}}; credits = []
    for kind, (prefs, keys, size, tile) in TEX.items():
        aid = pick(textures, prefs, keys, kind)
        if not aid: continue
        a = textures[aid]; dim = a.get('dimensions') or []
        metres = round(dim[0] / 1000, 2) if dim and dim[0] else tile
        print(f'  {kind}: {aid} ({a.get("name")}), {metres} m tile')
        if only_list: continue
        files = api('/files/' + aid)
        cu = best_url(files, 'Diffuse', ['2k', '1k', '4k'], 'jpg') or best_url(files, 'Diffuse', ['2k', '1k'], 'png')
        nu = best_url(files, 'nor_gl', ['2k', '1k', '4k'], 'jpg') or best_url(files, 'nor_gl', ['2k', '1k'], 'png')
        if not cu or not nu: print(f'  {kind}: missing diffuse/normal, skipped'); continue
        c = get(cu, os.path.join(tmp, kind + '_c' + os.path.splitext(cu)[1]))
        n = get(nu, os.path.join(tmp, kind + '_n' + os.path.splitext(nu)[1]))
        col = match_mean(load_rgb(c, size), os.path.join(tex_dir, kind + '.jpg'))
        col.save(os.path.join(tex_dir, kind + '.jpg'), quality=84, optimize=True, progressive=True)
        load_rgb(n, size).save(os.path.join(tex_dir, kind + '_n.jpg'), quality=88, optimize=True)
        photo['tile'][kind] = metres; credits.append(f'{kind}: {a.get("name")} - https://polyhaven.com/a/{aid}')
    for mid, (prefs, tags, target) in SKY.items():
        skies = {i: a for i, a in hdris.items() if 'skies' in [c.lower() for c in a.get('categories', [])] or 'puresky' in i}
        aid = next((p for p in prefs if p in hdris), None) or pick(skies, [], tags, mid)
        if not aid: continue
        print(f'  sky {mid}: {aid} ({hdris[aid].get("name")})')
        if only_list: continue
        files = api('/files/' + aid)
        hu = best_url(files, 'hdri', ['2k', '1k'], 'hdr')
        hdr = read_hdr(get(hu, os.path.join(tmp, mid + '.hdr')))
        img, fog, sun = make_sky(hdr, mid, target)
        img.save(os.path.join(sky_dir, mid + '.jpg'), quality=85, optimize=True, progressive=True)
        photo['sky'][mid] = {'src': f'maps/sky/{mid}.jpg', 'fog': fog, 'sun': sun}
        print(f'    fog {fog}, HDRI sun elevation {sun}')
        credits.append(f'sky {mid}: {hdris[aid].get("name")} - https://polyhaven.com/a/{aid}')
    if only_list: return
    with open(os.path.join(game, 'maps/photo.js'), 'w') as f:
        f.write('/* Poly Haven (CC0) photo textures and skies, written by tools/polyhaven.py */\nwindow.VB_PHOTO = ' + json.dumps(photo) + ';\n')
    with open(os.path.join(game, 'maps/CREDITS-polyhaven.txt'), 'w') as f:
        f.write('Map textures and skies from Poly Haven (https://polyhaven.com), CC0 public domain.\n' + '\n'.join(credits) + '\n')
    print('wrote maps/photo.js and maps/CREDITS-polyhaven.txt')


if __name__ == '__main__':
    main()
