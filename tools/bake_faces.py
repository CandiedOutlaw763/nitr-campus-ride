"""Packs each person's body, head and hair pictures into one small image and warms the skin tone."""
import sys, glob, colorsys
import numpy as np
from PIL import Image
SRC, OUT = sys.argv[1:3]
P = dict(m1='Male_Adult_08', m2='Male_Adult_09', m3='Male_Adult_11', m4='Male_Adult_17', m5='Male_Adult_14', f1='Female_Adult_05', f2='Female_Adult_08', f3='Female_Adult_14', g1='Security_Male_01')
TONE = dict(m1=(.62,.46,.35), m2=(.55,.39,.29), m3=(.66,.49,.37), m4=None, m5=(.6,.44,.33), f1=(.68,.51,.39), f2=(.61,.45,.34), f3=(.7,.53,.41), g1=(.5,.36,.27))
for k, n in P.items():
    im = {}
    for part in ('body', 'head', 'opacity'):
        f = glob.glob(f'{SRC}/tga/{n}__*{part}_color.tga'); im[part] = np.asarray(Image.open(f[0]).convert('RGBA').resize((512, 512), Image.LANCZOS)).astype(float)/255 if f else np.zeros((512, 512, 4))
    im['body'][..., 3] = im['head'][..., 3] = 1
    if TONE[k]:
        h = im['head'][120:420, 120:400, :3].reshape(-1, 3); lum = h.mean(1); skin = np.median(h[(lum > np.percentile(lum, 35)) & (h[:, 0] > h[:, 2]*1.15)], 0); sc = skin/skin.sum()
        for part in ('head', 'body'):
            c = im[part][..., :3]; s = c.sum(-1, keepdims=True)+1e-4; d = np.linalg.norm(c/s-sc, axis=-1); m = np.clip(1-(d-.035)/.04, 0, 1)*np.clip((c.mean(-1)-.16)/.15, 0, 1)
            if part == 'body': m = np.where(d < .045, m, 0)
            im[part][..., :3] = c*(1-m[..., None])+np.clip(c*(np.array(TONE[k])/skin), 0, 1)*m[..., None]
    a = np.zeros((1024, 1024, 4)); a[:512, :512] = im['body']; a[:512, 512:] = im['head']; a[512:, :512] = im['opacity']
    Image.fromarray((np.clip(a, 0, 1)*255).astype(np.uint8), 'RGBA').save(f'{OUT}/{k}.webp', quality=82, exact=True)
