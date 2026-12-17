"""More Poly Haven (CC0) textures and a ruins sky, for the rebuilt maps. Uses the helpers in polyhaven.py.
    python3 tools/polyhaven2.py .          download + convert (writes maps/tex/<name>.jpg + _n.jpg, maps/sky/ruins2.jpg, maps/photo2.json)
    python3 tools/polyhaven2.py . --list   only print the picks
Never overwrites a texture the game already has, and never re-uses an asset the game already uses."""
import json, os, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import polyhaven as P
import numpy as np
from PIL import Image

USED = {'aerial_beach_01', 'dry_ground_rocks', 'snow_02', 'snow_03', 'concrete_wall_008', 'red_brick_03', 'wood_planks', 'metal_plate',
        'corrugated_iron', 'hessian_230', 'pine_bark'}
# name -> (preferred ids, keywords, size px, target mean brightness 0..255)
TEX2 = {
    'plaster':    (['plastered_wall_02', 'plastered_wall_04', 'plastered_wall', 'white_plaster_02', 'painted_plaster_wall', 'plaster_grey_04'], ['plastered wall', 'plaster'], 1024, 175),
    'brokenwall': (['broken_wall', 'damaged_plaster', 'broken_brick_wall', 'brick_wall_damaged'], ['broken wall', 'damaged', 'broken'], 1024, 150),
    'cinder':     (['concrete_block_wall', 'cinder_block_wall', 'concrete_blocks', 'grey_cinder_block_wall', 'concrete_block_wall_02'], ['cinder', 'concrete block', 'breeze block', 'blocks'], 512, 165),
    'rustmetal':  (['rusty_metal_02', 'rusty_metal_sheet', 'rusty_metal_03', 'rust_coarse_01', 'rusty_metal'], ['rusty metal', 'rust'], 512, 120),
    'corrugated2':(['corrugated_iron_02', 'corrugated_iron_03', 'rusty_corrugated_iron', 'painted_corrugated_metal'], ['corrugated'], 512, 150),
    'floor':      (['concrete_floor_damaged_01', 'concrete_floor_worn_001', 'dirty_concrete', 'concrete_floor_01', 'concrete_floor_03'], ['concrete floor', 'floor'], 1024, 140),
    'rock':       (['rock_face', 'rock_wall_08', 'cliff_side', 'rock_wall_02', 'rocky_terrain'], ['rock face', 'cliff', 'rock wall', 'rock'], 1024, 130),
    'sandstone':  (['sandstone_cracks', 'red_sandstone_wall', 'sandstone_blocks_08', 'rock_wall_10', 'red_rock'], ['sandstone', 'red rock'], 1024, 165),
}
SKY2 = {'ruins2': (['belfast_sunset_puresky', 'qwantani_sunset_puresky', 'qwantani_dusk_2_puresky', 'kloofendal_misty_morning_puresky', 'moonlit_golf_puresky'], ['sunset', 'dusk'], 0.42)}


def level(im, target):
    a = np.asarray(im, float); m = (a.reshape(-1, 3) @ np.array([0.2126, 0.7152, 0.0722])).mean()
    a = a * (target / max(m, 1))
    a = np.where(a > 225, 225 + (1 - np.exp(-(a - 225) / 30)) * 30, a)
    return Image.fromarray(np.ascontiguousarray(np.clip(a, 0, 255).astype(np.uint8)), 'RGB')


def main():
    game = sys.argv[1]; only = '--list' in sys.argv
    tex = os.path.join(game, 'maps/tex'); sky = os.path.join(game, 'maps/sky'); tmp = tempfile.mkdtemp(prefix='ph2_')
    textures = {k: v for k, v in P.api('/assets?t=textures').items() if k not in USED}
    hdris = P.api('/assets?t=hdris')
    out = {'tile': {}, 'sky': {}, 'credits': []}
    for name, (prefs, keys, size, target) in TEX2.items():
        if os.path.exists(os.path.join(tex, name + '.jpg')): print(f'  {name}: already there, skipped'); continue
        aid = P.pick(textures, prefs, keys, name)
        if not aid: continue
        a = textures.pop(aid); dim = a.get('dimensions') or []
        metres = round(dim[0] / 1000, 2) if dim and dim[0] else 2.0
        print(f'  {name}: {aid} ({a.get("name")}), {metres} m')
        if only: continue
        files = P.api('/files/' + aid)
        cu = P.best_url(files, 'Diffuse', ['2k', '1k', '4k'], 'jpg') or P.best_url(files, 'Diffuse', ['2k', '1k'], 'png')
        nu = P.best_url(files, 'nor_gl', ['2k', '1k', '4k'], 'jpg') or P.best_url(files, 'nor_gl', ['2k', '1k'], 'png')
        if not cu or not nu: print(f'  {name}: no diffuse/normal, skipped'); continue
        c = P.get(cu, os.path.join(tmp, name + '_c' + os.path.splitext(cu)[1])); n = P.get(nu, os.path.join(tmp, name + '_n' + os.path.splitext(nu)[1]))
        level(P.load_rgb(c, size), target).save(os.path.join(tex, name + '.jpg'), quality=84, optimize=True, progressive=True)
        P.load_rgb(n, size).save(os.path.join(tex, name + '_n.jpg'), quality=82, optimize=True)
        out['tile'][name] = metres; out['credits'].append(f'{name}: {a.get("name")} - https://polyhaven.com/a/{aid}')
    for mid, (prefs, tags, target) in SKY2.items():
        aid = next((p for p in prefs if p in hdris), None)
        if not aid:
            cand = [(a.get('download_count', 0), i) for i, a in hdris.items() if 'puresky' in i and any(t in ' '.join(a.get('tags', []) + a.get('categories', [])).lower() for t in tags)]
            aid = max(cand)[1] if cand else None
        if not aid: print(f'  sky {mid}: none'); continue
        print(f'  sky {mid}: {aid} ({hdris[aid].get("name")})')
        if only: continue
        files = P.api('/files/' + aid); hu = P.best_url(files, 'hdri', ['2k', '1k'], 'hdr')
        img, fog, sun = P.make_sky(P.read_hdr(P.get(hu, os.path.join(tmp, mid + '.hdr'))), 'ruins', target)
        img.save(os.path.join(sky, mid + '.jpg'), quality=85, optimize=True, progressive=True)
        out['sky'][mid] = {'src': f'maps/sky/{mid}.jpg', 'fog': fog, 'sun': sun}
        out['credits'].append(f'sky {mid}: {hdris[aid].get("name")} - https://polyhaven.com/a/{aid}')
    if only: return
    with open(os.path.join(game, 'maps/photo2.json'), 'w') as f: json.dump(out, f, indent=1)
    print('wrote maps/photo2.json')


if __name__ == '__main__':
    main()
