"""Bakes open map data into the files the game loads.
Inputs (see README for where they come from): raw.json (OpenStreetMap), overture.geojson (building
outlines), canopy.npz (tree heights), dem.npz (ground elevation), s2nov.npz (Sentinel-2 colour).
Usage: python build_world.py <input folder> <output folder>"""
import sys, json, math, gzip
import numpy as np, shapely
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from pyproj import Transformer
from shapely.geometry import shape, Polygon, LineString, Point, box, MultiPolygon
from shapely.ops import unary_union
from shapely import affinity
from shapely.strtree import STRtree
SRC, OUT = sys.argv[1], sys.argv[2]
LA, LO = 22.2505, 84.9055
KX, KY = 111320*math.cos(math.radians(LA)), 110740
X0, X1, Y0, Y1 = -1408, 1408, -736, 672          # detailed area, metres
rng = np.random.default_rng(7)
ll = lambda lon, lat: ((lon-LO)*KX, (lat-LA)*KY)
def loc(g): return affinity.affine_transform(g, [KX, 0, 0, KY, -LO*KX, -LA*KY])

osm = json.load(open(f'{SRC}/raw.json', encoding='utf-8'))['elements']
def tags(e): return e.get('tags', {})
def way_pts(w): return [ll(p['lon'], p['lat']) for p in w['geometry']]
def way_poly(w):
    p = way_pts(w)
    return Polygon(p).buffer(0) if len(p) > 3 else None
campus = next(way_poly(w) for w in osm if w['type'] == 'way' and w['id'] == 150794461)
rect = box(X0, Y0, X1, Y1)

# ---------- ground height ----------
d = np.load(f'{SRC}/dem.npz'); H = nd.gaussian_filter(d['m'].astype(float), 2.0)
dw, ds, de, dn = d['b']
def height(x, y):
    lon, lat = np.asarray(x)/KX+LO, np.asarray(y)/KY+LA
    c = (lon-dw)/(de-dw)*H.shape[1]-.5; r = (dn-lat)/(dn-ds)*H.shape[0]-.5
    return nd.map_coordinates(H, [r, c], order=3, mode='nearest')
base = float(height([-440], [375])[0])

# ---------- roads ----------
W = {'tertiary': 8.5, 'unclassified': 6, 'residential': 5.6, 'living_street': 5, 'service': 4.6, 'footway': 2.4, 'path': 1.8}
roads = []
for w in osm:
    t = tags(w).get('highway')
    if w['type'] == 'way' and t in W and len(w['geometry']) > 1:
        ls = LineString(way_pts(w))
        if ls.intersects(rect.buffer(300)):
            wd = W[t] + (1.4 if t == 'residential' and tags(w).get('name') and ls.intersects(campus) else 0)
            if tags(w).get('width'):
                try: wd = float(tags(w)['width'])
                except ValueError: pass
            roads.append((ls, wd, t, tags(w).get('name', ''), tags(w).get('surface', '')))
car = unary_union([l.buffer(w/2, cap_style=1) for l, w, t, n, s in roads if t not in ('footway', 'path') and s != 'dirt'])
car = car.buffer(4).buffer(-4)                                       # round the junction corners
paved = [l.buffer(w/2) for l, w, t, n, s in roads if t in ('footway', 'path')]
pitches, courts, water, gardens = [], [], [], []
for w in osm:
    if w['type'] != 'way' or 'geometry' not in w: continue
    T = tags(w); p = way_poly(w)
    if p is None or p.is_empty: continue
    if T.get('amenity') in ('parking', 'bicycle_parking'): paved.append(p)
    if T.get('natural') == 'water' or T.get('leisure') == 'swimming_pool': water.append(p)
    if T.get('leisure') in ('pitch', 'stadium') or T.get('name') == 'NCC Ground': (courts if p.area < 1300 else pitches).append((p, T.get('sport', '')))
    if T.get('leisure') in ('garden', 'park'): gardens.append(p)

# ---------- ponds from the satellite's near-infrared band ----------
s = np.load(f'{SRC}/s2nov.npz'); g, n, r_, b_ = [s[k].astype(float) for k in ('green', 'nir', 'red', 'blue')]
ndwi = (g-n)/(g+n+1)
tr = Transformer.from_crs(str(s['crs']), 4326, always_xy=True); sb = s['b']
wet = nd.zoom(ndwi, 4, order=1) > -0.02
lab, k = nd.label(wet)
import rasterio.features, rasterio.transform
A = rasterio.transform.from_bounds(*sb, wet.shape[1], wet.shape[0])
for geom, v in rasterio.features.shapes(lab.astype(np.int32), mask=wet, transform=A):
    p = shape(geom)
    if p.area < 900: continue
    p = Polygon([ll(*tr.transform(*q)) for q in p.exterior.coords]).buffer(6).buffer(-10).buffer(5).simplify(1.2)
    for q in (p.geoms if hasattr(p, 'geoms') else [p]):
        if q.area > 900 and q.intersects(rect) and not any(q.intersection(o).area > .3*q.area for o in water): water.append(q.difference(car.buffer(3)))
water = [q for p in water if p.intersects(rect) for q in (p.geoms if hasattr(p, 'geoms') else [p]) if q.area > 60]

# ---------- buildings ----------
raw = [(loc(shape(f['geometry'])).buffer(0), f['properties']) for f in json.load(open(f'{SRC}/overture.geojson', encoding='utf-8'))['features']]
raw = [(q, p) for g0, p in raw if g0.intersects(rect.buffer(260)) for q in (g0.geoms if hasattr(g0, 'geoms') else [g0])]
def P(cx, cy, w, dp, a):  # rectangle by centre, size and angle
    return affinity.rotate(box(cx-w/2, cy-dp/2, cx+w/2, cy+dp/2), a, origin=(cx, cy))
ANG = 21.0
PEACH, CREAM, PINK, WHITE, RED, TERRA = '#d99a70', '#e6d7b4', '#cf9c8c', '#e8e4da', '#8f2f28', '#bf6a48'
# x, y, name, style, floors, floor height, wall, accent, trim
# styles: 0 plain windows, 1 ribbon windows, 2 tall teal glazing, 3 glass front, 4 house, 5 workshop, 6 hall without windows
LM = [
 (-326, 340, 'Biju Patnaik Central Library', 1, 4, 3.7, '#dcd8cc', '#8fa3b5', '#7a8696'),
 (-515, 248, 'Bhubaneswar Behera Auditorium', 6, 1, 11, '#e9dcc0', RED, RED), (-422, 202, 'Pandit Ravishankar Hall', 0, 2, 4, CREAM, RED, RED),
 (-437, 150, 'Rajendra Mishra Hall', 0, 2, 4, CREAM, RED, RED), (-380, 172, 'Mechanical Department', 0, 2, 4.2, PEACH, RED, RED),
 (-322, 200, 'Physics and Chemistry', 0, 3, 3.8, PEACH, RED, RED), (-256, 221, 'Central Workshop', 5, 1, 7.5, '#dcc9a4', RED, '#8a4a38'),
 (-177, 264, 'Chemical Engineering', 0, 3, 3.8, PEACH, RED, RED), (-116, 222, 'Biotechnology and Medical Engineering', 2, 4, 3.8, PINK, TERRA, '#b98a78'),
 (-91, 214, 'School of Management', 2, 4, 3.8, PINK, TERRA, '#b98a78'), (-216, 372, 'Mining Engineering', 0, 3, 3.8, '#dcb48c', RED, RED),
 (-216, 350, 'Mining Engineering', 0, 2, 3.8, '#dcb48c', RED, RED), (-138, 394, 'Ceramic Engineering', 0, 3, 3.8, PEACH, RED, RED),
 (-217, 512, 'TIIR', 3, 4, 3.8, '#e4e0d4', '#5f8fb5', '#a9b4bd'), (-494, 136, 'Computer Science', 0, 3, 3.7, '#e0b894', RED, RED),
 (-411, 43, 'Electrical Sciences', 2, 4, 3.8, '#cf9a88', '#b9b5ac', '#a8a49b'), (-176, -24, 'Mechanical Sciences', 2, 4, 3.8, '#c98a74', '#b9b5ac', '#a8a49b'),
 (-63, 97, 'Lecture Annexe 1 (Koel)', 2, 3, 4.3, '#c78a72', '#a9553d', '#b8876f'), (-33, 26, 'Lecture Annexe 2 (Sankha)', 2, 3, 4.3, '#c78a72', '#a9553d', '#b8876f'),
 (-597, 166, 'Student Activity Centre', 1, 2, 4.2, CREAM, RED, RED), (-590, 146, 'Student Activity Centre', 0, 2, 3.8, CREAM, RED, RED),
 (92, 458, 'Gymnasium', 5, 1, 8, '#cfd3d2', '#4b7fa8', '#6c7a84'), (282, 420, 'Market Complex', 0, 2, 3.4, '#e2cda0', RED, RED),
 (70, 208, 'SSB Hall of Residence', 0, 3, 3.4, '#e0c26e', '#f0ead8', RED), (54, 190, 'SSB Hall of Residence', 0, 2, 3.4, '#e0c26e', '#f0ead8', RED),
 (205, 262, 'M. Visvesvaraya Hall', 0, 3, 3.4, '#d3a294', '#e9dccf', '#8a5a50'), (274, 270, 'M. Visvesvaraya Hall', 0, 3, 3.4, '#d3a294', '#4c78b0', '#8a5a50'),
 (330, 290, 'G. D. Birla Hall', 0, 3, 3.4, WHITE, '#4c78b0', '#9a4a42'), (463, 340, 'D. B. Ambedkar Hall', 0, 3, 3.4, '#dba06c', '#d9b53c', '#8a4a38'),
 (524, 412, 'M. S. Swaminathan Hall', 0, 3, 3.4, '#a88478', '#8a665c', '#6d4c44'), (525, 370, 'M. S. Swaminathan Hall', 0, 3, 3.4, '#a88478', '#8a665c', '#6d4c44'),
 (590, 400, 'M. S. Swaminathan Hall', 0, 4, 3.4, '#a88478', '#8a665c', '#6d4c44'), (650, 398, 'Dosa Plaza', 0, 1, 4, '#e6cf96', RED, RED),
 (712, 465, 'Homi Bhabha Hall', 0, 4, 3.4, '#e3d3ad', '#c98a3c', '#9a5a3c'), (540, 195, 'Vikram Sarabhai Hall', 0, 4, 3.4, '#dccfb2', '#a8a49a', '#8f8b80'),
 (567, 462, 'Night Canteen', 0, 1, 3.6, '#d9c08c', RED, RED), (425, 303, 'Chief Warden Office', 0, 2, 3.4, CREAM, RED, RED),
 (-535, -52, 'School', 0, 2, 3.6, '#e6c9a0', '#8f3b34', '#8f3b34'), (362, -55, 'Student Activity Centre (new)', 3, 2, 4.4, '#dfe0dc', '#4f86a8', '#8a979f'),
 (806, 344, 'Satish Dhawan Hall', 0, 4, 3.4, WHITE, '#b23a30', '#b23a30'),
]
SD = {(717,318),(710,268),(764,248),(806,346),(858,325),(836,275)}
B, used = [], []
def add(poly, **k):
    poly = poly.simplify(.25)
    if poly.area > 9: B.append(dict(poly=poly, **k))
# match each landmark point to the building that holds it, or the closest one
RT = STRtree([q for q, _ in raw]); LMI = {}
for L in LM:
    q = Point(L[0], L[1]); near_ = [(raw[i][0].distance(q), i) for i in RT.query(q.buffer(14)) if raw[i][0].area > 120 and not (raw[i][0].area > 9000 and 'CVR' in str(raw[i][1].get('names')))]
    if near_: LMI[min(near_)[1]] = L
for ri, (poly, p) in enumerate(raw):
    c = poly.representative_point(); nm = (p.get('names') or {}).get('primary') or ''
    if poly.contains(Point(-250, 125)) and poly.area > 5000: continue                    # Golden Jubilee: rebuilt below
    if poly.contains(Point(-425, 290)) and poly.area > 5000: continue                    # main building: rebuilt below
    if nm.startswith('CVR') and poly.area > 9000: continue                               # whole plot, not the hall
    inside = campus.contains(c)
    if poly.contains(Point(785, 300)) or any(poly.contains(Point(a, b)) for a, b in SD): # Satish Dhawan: blocks round courtyards
        L = LM[-1]; ring = poly if poly.contains(Point(785, 300)) else poly.difference(poly.buffer(-11, join_style=2))
        add(ring, k='hall', name=L[2], s=0, f=1 if ring is poly else 4, fh=4.2 if ring is poly else 3.4, c=L[6], a=L[7], t=L[8]); continue
    L = LMI.get(ri)
    if L:
        if 'Lecture Annexe' in L[2]: poly = poly.difference(Point(L[0], L[1]).buffer(9.5))
        add(poly, k='hall' if 'Hall of' in L[2] or L[2].endswith('Hall') and 'ankar' not in L[2] and 'Mishra' not in L[2] else 'acad', name=L[2], s=L[3], f=L[4], fh=L[5], c=L[6], a=L[7], t=L[8]); continue
    if poly.intersects(Polygon([(-150,500),(80,500),(80,660),(-150,660)])) and inside and poly.area > 300:
        add(poly, k='hall', name='C. V. Raman Hall', s=0, f=4, fh=3.4, c='#e8dfc6', a='#b9674a', t='#a4604a'); continue
    if -860 < c.x < -640 and -120 < c.y < 80 and inside and poly.area > 250:
        add(poly, k='hall', name='K. M. Stree Hall', s=0, f=4, fh=3.4, c='#ece8dc', a='#d9b640', t='#3f8fb0'); continue
    a = poly.area
    if inside:
        big = a > 420
        cols = ['#e8d6a8', '#e6c998', '#dfc7a0', '#ead9b8', '#e2bf90']; col = cols[int(abs(c.x*7+c.y*3)) % 5]
        flats = c.x > -430 and c.y < -90
        add(poly, k='acad' if big and c.x > -650 else 'quarter', name=nm, s=0 if big or flats else 4, f=3 if flats and a > 90 else 2 if a > 230 else 1, fh=3.3, c=col, a=RED, t='#9a4a38')
    else:
        cols = ['#e9dcc4', '#d8c3a8', '#c9d3d0', '#e3c4a8', '#dfd9cf', '#cfd8bf', '#e8cfcf', '#c8cfdd', '#e6d29a']
        add(poly, k='town', name='', s=0, f=int(1 + (a > 60)*rng.integers(0, 3)), fh=3.2, c=cols[rng.integers(9)], a='#8a7a6a', t='#a89a88')
def R(u, v, w, dp, o, ang): # block in a rotated frame at origin o
    a = math.radians(ang); return P(o[0]+u*math.cos(a)-v*math.sin(a), o[1]+u*math.sin(a)+v*math.cos(a), w, dp, ang)
# main building: long front slab, two behind it, linked round courtyards
MO, MA = (-425.5, 306), 22.4
for u, v, w, dp, f in ((0, 19.5, 136, 13, 4), (0, -19, 128, 12, 3), (-61, 0, 11, 26, 3), (61, 0, 11, 26, 3), (4, 0, 12, 26, 3)):
    add(R(u, v, w, dp, MO, MA), k='acad', name='Main Building', s=1, f=f, fh=3.9, c='#dfa57e', a=RED, t='#cf9468', lm='main' if f == 4 else '')
add(P(-411, 252, 98, 13, 19.8), k='acad', name='Metallurgical and Materials Engineering', s=0, f=3, fh=3.8, c=PEACH, a=RED, t=RED)
add(P(-421, 268, 12, 20, 19.8), k='acad', name='Main Building', s=0, f=2, fh=3.8, c=PEACH, a=RED, t=RED)
# Golden Jubilee Building: thin tower and a long stepped block
GO, GA = (-262, 126), 21.5
for u, v, w, dp, f, nme in ((-58, 0, 22, 13, 13, 'tower'), (4, 2, 100, 21, 6, 'block'), (4, -15, 88, 15, 4, 'step'), (4, -28, 72, 13, 2, 'step')):
    add(R(u, v, w, dp, GO, GA), k='acad', name='Golden Jubilee Building', s=1, f=f, fh=3.9, c='#b8704e', a='#e9dcc4', t='#e2d3b8', lm='gjb'+nme)
tree = STRtree([b['poly'] for b in B])

# ---------- rasters ----------
TW, TH, SS = 4096, 2048, 2
def draw(polys, w=TW*SS, h=TH*SS):
    im = Image.new('L', (w, h)); dr = ImageDraw.Draw(im)
    fx = lambda c: [((x-X0)/(X1-X0)*w, (Y1-y)/(Y1-Y0)*h) for x, y in c]
    for p in polys:
        for q in (p.geoms if hasattr(p, 'geoms') else [p]):
            if q.is_empty or q.geom_type != 'Polygon': continue
            dr.polygon(fx(q.exterior.coords), fill=255)
            for i in q.interiors: dr.polygon(fx(i.coords), fill=0)
    return np.asarray(im) > 0
def sdf(polys):
    m = draw(polys); px = (X1-X0)/(TW*SS)
    dd = (nd.distance_transform_edt(~m)-nd.distance_transform_edt(m))*px
    return dd.reshape(TH, SS, TW, SS).mean((1, 3))
enc = lambda f: np.clip(128+f*30, 0, 255).astype(np.uint8)
fr, fp, fd = sdf([car]), sdf(paved), sdf([p for p, _ in pitches])
Image.fromarray(np.dstack([enc(fr), enc(fp), enc(fd)])).save(f'{OUT}/ground.png', optimize=True)

c = np.load(f'{SRC}/canopy.npz'); cm, cb = c['m'].astype(float), c['b']; t3 = Transformer.from_crs(4326, 3857, always_xy=True)
def canopy(x, y):
    X, Y = t3.transform(np.asarray(x)/KX+LO, np.asarray(y)/KY+LA)
    return nd.map_coordinates(cm, [(cb[3]-Y)/(cb[3]-cb[1])*cm.shape[0]-.5, (X-cb[0])/(cb[2]-cb[0])*cm.shape[1]-.5], order=1, mode='constant')
gx, gy = np.meshgrid(X0+(np.arange(2048)+.5)*(X1-X0)/2048, Y1-(np.arange(1024)+.5)*(Y1-Y0)/1024)
can = canopy(gx, gy); bm = draw([b['poly'] for b in B], 2048, 1024); px = (X1-X0)/2048
ao = 1-.5*nd.gaussian_filter((can > 2).astype(float), 1.6)
bd = nd.distance_transform_edt(~bm)*px; ao *= 1-.4*np.exp(-bd/1.6)
litter = nd.gaussian_filter((can > 4).astype(float), 2.2)
t2 = Transformer.from_crs(4326, str(s['crs']), always_xy=True)
def sat(a, x, y):
    X, Y = t2.transform(x/KX+LO, y/KY+LA)
    return nd.map_coordinates(a, [(sb[3]-Y)/(sb[3]-sb[1])*a.shape[0]-.5, (X-sb[0])/(sb[2]-sb[0])*a.shape[1]-.5], order=1, mode='nearest')
nv = np.clip(sat((n-r_)/(n+r_+1), gx, gy), 0, 1)
green = np.clip((nv-.18)/.42, 0, 1)
Image.fromarray((np.dstack([ao, green, litter])*255).astype(np.uint8)).save(f'{OUT}/mask.jpg', quality=88)
mx, my = np.meshgrid(X0+(np.arange(704)+.5)*(X1-X0)/704, Y1-(np.arange(352)+.5)*(Y1-Y0)/352)
rgb = np.dstack([sat(nd.gaussian_filter(k, .6), mx, my) for k in (r_, g, b_)])
rgb = np.clip((rgb-np.percentile(rgb, 1))/(np.percentile(rgb, 98)-np.percentile(rgb, 1)), 0, 1)**.7
Image.fromarray((rgb*255).astype(np.uint8)).save(f'{OUT}/tint.jpg', quality=88)

# ---------- trees ----------
yy, xx = np.mgrid[Y0:Y1:1.2, X0:X1:1.2]; ch = nd.gaussian_filter(canopy(xx, yy), .8)
pk = (ch == nd.maximum_filter(ch, 5)) & (ch > 2.4)
pts = np.column_stack([xx[pk], yy[pk], ch[pk]]); pts = pts[np.argsort(-pts[:, 2])]
fx, fy = np.meshgrid(np.arange(X0, X1, 3.2), np.arange(Y0, Y1, 3.2)); fx = fx+rng.uniform(-1.6, 1.6, fx.shape); fy = fy+rng.uniform(-1.6, 1.6, fy.shape); fh = canopy(fx, fy); ok = fh > 2.6
fill = np.column_stack([fx[ok], fy[ok], fh[ok]*rng.uniform(.75, 1, ok.sum())]); rng.shuffle(fill); pts = np.vstack([pts, fill])
grid, keep = {}, []
sdat = lambda f, x, y: f[int(min(max((Y1-y)/(Y1-Y0)*TH, 0), TH-1)), int(min(max((x-X0)/(X1-X0)*TW, 0), TW-1))]
wu = unary_union(water)
for x, y, h in pts:
    x += rng.uniform(-.5, .5); y += rng.uniform(-.5, .5)
    r = (3.9+.14*h)*(1.0 if y > -560 and -1300 < x < 960 else 1.5); k0 = (int(x//8), int(y//8))
    if any((x-a)**2+(y-b)**2 < r*r for i in (-1, 0, 1) for j in (-1, 0, 1) for a, b, _ in grid.get((k0[0]+i, k0[1]+j), [])): continue
    if sdat(fr, x, y) < 1.3 or sdat(fp, x, y) < .7 or sdat(fd, x, y) < 1.5: continue
    q = Point(x, y)
    if any(B[i]['poly'].distance(q) < 1.6 for i in tree.query(q.buffer(1.6))) or wu.distance(q) < 1.5: continue
    grid.setdefault(k0, []).append((x, y, h)); keep.append((x, y, h))
keep = np.array(keep)
# height above ground, species: 0 broad, 1 tall narrow, 2 palm, 3 flowering, 4 shrub
hh = np.clip(keep[:, 2]*1.25+1.5, 3, 24); u = rng.random(len(keep))
sp = np.where(hh < 5, 4, np.where(u < .62, 0, np.where(u < .82, 1, np.where(u < .9, 2, 3))))
q16 = lambda v, a, b: np.clip((v-a)/(b-a)*65535, 0, 65535).astype('<u2')
np.column_stack([q16(keep[:, 0], X0, X1), q16(keep[:, 1], Y0, Y1), q16(hh, 0, 32), (sp*256+rng.integers(0, 256, len(keep))).astype('<u2')]).tofile(f'{OUT}/trees.bin')

# ---------- terrain grids ----------
def grid_h(x0, x1, y0, y1, step):
    xs, ys = np.arange(x0, x1+.1, step), np.arange(y1, y0-.1, -step); a, b = np.meshgrid(xs, ys); return a, b, height(a, b)-base
a, b, near = grid_h(X0, X1, Y0, Y1, 8)
levels = []
for p in water:
    ring = np.array(p.exterior.coords); lv = float(np.min(height(ring[:, 0], ring[:, 1]))-base-.35); levels.append(lv)
    dist = shapely.distance(p, shapely.points(a, b)) if p.area > 500 else np.full(a.shape, 999.)
    near = np.where(dist <= 0, lv-1.4, np.where(dist < 18, lv+.35+(near-lv-.35)*np.clip((dist-6)/12, 0, 1), near))
_, _, far = grid_h(-2600, 2600, -1700, 2360, 40)
lo, hi = float(min(near.min(), far.min())), float(max(near.max(), far.max()))
q16(near, lo, hi).tofile(f'{OUT}/near.bin'); q16(far, lo, hi).tofile(f'{OUT}/far.bin')

# ---------- network for people and traffic ----------
key, nodes, edges = {}, [], []
def node(p):
    k = (round(p[0], 1), round(p[1], 1))
    if k not in key: key[k] = len(nodes); nodes.append(k)
    return key[k]
for l, w, t, nme, sf in roads:
    if not l.intersects(campus.buffer(25)): continue
    pr = [node(p) for p in l.coords]
    for i, j in zip(pr, pr[1:]):
        if i != j: edges.append([i, j, round(w, 1), 1 if t in ('footway', 'path') else 0])
r1 = lambda v: round(float(v), 1)
ringout = lambda rg: [r1(v) for q in list(rg.coords)[:-1] for v in (q[0], -q[1])]
out = dict(
 rect=[X0, X1, -Y1, -Y0], near=[near.shape[1], near.shape[0], 8], far=[far.shape[1], far.shape[0], 40, -2600, -2360], h=[lo, hi],
 water=[dict(p=ringout(p.exterior), y=round(lv, 2)) for p, lv in zip(water, levels)],
 campus=ringout(campus.exterior),
 courts=[dict(p=ringout(p.minimum_rotated_rectangle.exterior), s=sp_) for p, sp_ in courts if campus.intersects(p)],
 pitches=[dict(p=ringout(p.simplify(1).exterior), s=sp_) for p, sp_ in pitches if campus.intersects(p)],
 gardens=[ringout(p.simplify(.5).exterior) for p in gardens if p.geom_type == 'Polygon'],
 nodes=[v for q in nodes for v in (q[0], -q[1])], edges=edges,
 roads=[dict(p=[r1(v) for q in l.coords for v in (q[0], -q[1])], w=round(w, 1), t=t, n=nme) for l, w, t, nme, sf in roads],
 buildings=[dict(p=[ringout(b['poly'].exterior)]+[ringout(i) for i in b['poly'].interiors], **{k: v for k, v in b.items() if k != 'poly' and v != ''}) for b in B if b['poly'].geom_type == 'Polygon'])
json.dump(out, open(f'{OUT}/world.json', 'w'), separators=(',', ':'))
print('buildings', len(B), {k: sum(b['k'] == k for b in B) for k in ('acad', 'hall', 'quarter', 'town')}, 'trees', len(keep), np.bincount(sp), 'ponds', [round(p.area) for p in water], 'edges', len(edges), 'relief', round(lo), round(hi), 'campus relief', round(float(near.min()), 1), round(float(near.max()), 1))
names = {b.get('name') for b in B}; print('landmarks missing', [L[2] for L in LM if L[2] not in names])
