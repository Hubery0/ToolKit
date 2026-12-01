# -*- coding: utf-8 -*-
"""裁掉预览长图底部的空白，便于评审（产物在 .design/preview/）"""
import os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
PREVIEW = os.path.join(HERE, 'preview')
NAMES = ['p1-index', 'p2-convert', 'p3-empty', 'p4-more', 'p5-modal', 'p6-discover', 'p8-mark', 'p9-cut', 'p10-stitch', 'p11-resize', 'p12-calc', 'p13-unit', 'p14-plan']


def crop_one(name):
    src = os.path.join(PREVIEW, name + '.png')
    img = Image.open(src).convert('RGB')
    w, h = img.size
    bg = img.getpixel((2, h - 2))
    last = 0
    px = img.load()
    for y in range(h - 1, -1, -1):
        diff = False
        for x in range(0, w, 7):
            if px[x, y] != bg:
                diff = True
                break
        if diff:
            last = y
            break
    out = img.crop((0, 0, w, min(h, last + 24)))
    dst = os.path.join(PREVIEW, name + '-crop.png')
    out.save(dst, 'PNG', optimize=True)
    print('%s  %dx%d -> %dx%d  %d bytes' % (name, w, h, out.size[0], out.size[1], os.path.getsize(dst)))


for n in NAMES:
    if os.path.exists(os.path.join(PREVIEW, n + '.png')):
        crop_one(n)
