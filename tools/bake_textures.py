"""Ground textures (Poly Haven, CC0) and foliage sprays made from leaf scans (ambientCG, CC0)."""
import sys, math, numpy as np
from PIL import Image, ImageFilter, ImageDraw, ImageEnhance
from scipy import ndimage as nd
SRC, OUT = sys.argv[1:3]; rng = np.random.default_rng(3)
for k, n in dict(grass='leafy_grass', dirt='red_laterite_soil_stones', asphalt='asphalt_02', paving='concrete_pavers', litter='leaves_forest_ground', plaster='grey_plaster_02', bark='bark_brown_02').items():
    im = Image.open(f'{SRC}/{n}_diff.jpg').convert('RGB'); s = 512 if k in ('plaster', 'bark') else 1024
    a = np.asarray(im).astype(float); low = nd.gaussian_filter(np.pad(a, ((256,)*2, (256,)*2, (0, 0)), 'wrap'), (70, 70, 0))[256:-256, 256:-256]
    a = np.clip(a-low*.75+a.mean((0, 1))*.75, 0, 255)                      # even out big blotches so tiling shows less
    Image.fromarray(a.astype(np.uint8)).resize((s, s), Image.LANCZOS).save(f'{OUT}/{k}.webp', quality=80)
def leaves(n):
    c = Image.open(f'{SRC}/LeafSet{n}/LeafSet{n}_1K-JPG_Color.jpg').convert('RGB'); o = np.asarray(Image.open(f'{SRC}/LeafSet{n}/LeafSet{n}_1K-JPG_Opacity.jpg').convert('L'))
    lab, k = nd.label(o > 90); out = []
    for sl in nd.find_objects(lab):
        if (sl[0].stop-sl[0].start) > 90: i = Image.fromarray(np.dstack([np.asarray(c)[sl], o[sl]]), 'RGBA'); out.append(i if i.height >= i.width else i.rotate(90, expand=True))
    return out
def green(im, hue, sat, val):
    h, s, v = im.convert('RGB').convert('HSV').split(); h = h.point(lambda x: int(hue+(x-60)*.12)); s = s.point(lambda x: min(255, int(x*sat))); v = v.point(lambda x: min(255, int(x*val)))
    r = Image.merge('HSV', (h, s, v)).convert('RGB'); r.putalpha(im.getchannel('A')); return r
def spray(lv, size, count, spread, droop=0, flower=None, N=512):
    im = Image.new('RGBA', (N, N)); d = ImageDraw.Draw(im); root = np.array([N*.5, N*.97]); tw = []
    for k in range(7):
        a = -math.pi/2+(k-3)*.36+rng.normal(0, .06); L = N*(.86-.07*abs(k-3)); p = root.copy(); pts = [tuple(p)]
        for j in range(10): a += rng.normal(0, .07)+droop*.03*np.sign(k-3); p = p+np.array([math.cos(a), math.sin(a)])*L/10; pts.append(tuple(p))
        d.line(pts, fill=(74, 58, 40, 255), width=4 if k == 3 else 3); tw += [(np.array(q), a) for q in pts[2:]]
    order = rng.permutation(count)
    for i in order:
        q, a = tw[rng.integers(len(tw))]; l = lv[rng.integers(len(lv))]; s = size*rng.uniform(.7, 1.15); im2 = l.resize((max(4, int(l.width*s/l.height)), int(s)), Image.LANCZOS)
        im2 = ImageEnhance.Brightness(im2).enhance(rng.uniform(.5, 1.15)); ang = -math.degrees(a)-90+rng.normal(0, 48); r = im2.rotate(ang, expand=True, resample=Image.BICUBIC)
        c = q+np.array([math.cos(math.radians(-ang-90)), math.sin(math.radians(-ang-90))])*s*.42+rng.normal(0, spread, 2)
        im.alpha_composite(r, (int(np.clip(c[0]-r.width/2, 2, N-r.width-2)), int(np.clip(c[1]-r.height/2, 2, N-r.height-2))))
    if flower:
        for _ in range(260):
            q, a = tw[rng.integers(len(tw))]; c = q+rng.normal(0, 20, 2); col = np.array(flower)*rng.uniform(.75, 1.1)
            for b in range(5): e = c+np.array([math.cos(b*1.257), math.sin(b*1.257)])*4; d.ellipse([e[0]-4, e[1]-4, e[0]+4, e[1]+4], fill=tuple(int(min(255, x)) for x in col)+(255,))
    return im
heart = [green(l, 62, .92, .62) for l in leaves('023')]; oval = [green(l, 66, 1.0, .82) for l in leaves('024')]
lance = [green(l, 60, .8, .72) for l in leaves('013')]
def frond(N=512):
    im = Image.new('RGBA', (N, N)); d = ImageDraw.Draw(im)
    for i in range(64):
        t = i/64; x = N*.5; y = N*(.98-.95*t); L = N*.44*math.sin(math.pi*min(1, .18+t*.86))**.7
        for s in (-1, 1):
            a = -math.pi/2+s*(1.05-.55*t); e = (x+math.cos(a)*L, y+math.sin(a)*L); n = (math.sin(a)*5, -math.cos(a)*5); v = rng.uniform(.7, 1.1)
            d.polygon([(x-n[0], y-n[1]), (x+math.cos(a)*L*.5-n[0], y+math.sin(a)*L*.5-n[1]), e, (x+math.cos(a)*L*.5+n[0], y+math.sin(a)*L*.5+n[1]), (x+n[0], y+n[1])], fill=(int(78*v), int(112*v), int(44*v), 255))
    d.line([(N*.5, N*.99), (N*.5, N*.03)], fill=(140, 140, 80, 255), width=6); return im
def grass(N=512):
    im = Image.new('RGBA', (N, N)); d = ImageDraw.Draw(im)
    for i in range(130):
        x = rng.uniform(N*.12, N*.88); h = N*rng.uniform(.35, .95); b = rng.normal(0, .22)*h; w = rng.uniform(4, 8); v = rng.uniform(.6, 1.1); y = rng.uniform(.55, 1)
        c = (int(105*v), int((118+20*y)*v), int(48*v), 255); d.polygon([(x-w, N), (x-w*.6+b*.35, N-h*.55), (x+b, N-h), (x+w*.6+b*.35, N-h*.55), (x+w, N)], fill=c)
    return im
tiles = [spray(heart, 38, 1500, 17), spray(oval, 31, 1900, 17), spray(lance, 56, 1400, 17, 1), spray(oval, 28, 1300, 18, flower=(232, 74, 34)), frond(), grass()]
at = Image.new('RGBA', (1536, 1024))
for i, t in enumerate(tiles): at.paste(t, (i % 3*512, i//3*512))
a = np.asarray(at).astype(float); m = a[..., 3] > 40; ix = nd.distance_transform_edt(~m, return_distances=False, return_indices=True); a[..., :3] = a[..., :3][ix[0], ix[1]]    # bleed colour past the edges
Image.fromarray(a.astype(np.uint8), 'RGBA').resize((1536, 1024)).save(f'{OUT}/foliage.webp', quality=84, exact=True); Image.fromarray(a[..., :4].astype(np.uint8)).save('atlas.png')
bg = Image.new('RGBA', at.size, (150, 180, 210, 255)); bg.alpha_composite(at); bg.convert('RGB').resize((1152, 768)).save('atlas_chk.png')
