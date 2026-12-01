# -*- coding: utf-8 -*-
"""
生成 tabBar 图标（白卡片 + 彩色图标风格；激活色 = 品牌红）
未选中 = 蚀刻灰 #9AA1AB，选中 = 品牌红 #DC3A20（与 app.json 的 selectedColor 一致）
4 项：工具箱 / 加水印 / 发现 / 更多资源
"""
import os
from PIL import Image, ImageDraw

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'tabbar')
SIZE = 81
SS = 4
CANVAS = SIZE * SS

GRAY = (154, 161, 171, 255)
RED = (220, 58, 32, 255)


def new_img():
    return Image.new('RGBA', (CANVAS, CANVAS), (0, 0, 0, 0))


def stroke(d, p1, p2, color, width):
    """画线并补圆头（Pillow 没有 round cap，用端点圆模拟）"""
    d.line([p1, p2], fill=color, width=width)
    r = width / 2.0
    for (x, y) in (p1, p2):
        d.ellipse([x - r, y - r, x + r, y + r], fill=color)


def draw_toolbox(color):
    """工具箱：箱体 + 提手 + 中缝"""
    img = new_img()
    d = ImageDraw.Draw(img)
    w = int(CANVAS * 0.085)
    left, right = CANVAS * 0.12, CANVAS * 0.88
    top, bottom = CANVAS * 0.34, CANVAS * 0.84
    d.rounded_rectangle([left, top, right, bottom], radius=int(CANVAS * 0.07), outline=color, width=w)
    d.arc(
        [CANVAS * 0.36, CANVAS * 0.18, CANVAS * 0.64, CANVAS * 0.44],
        180,
        360,
        fill=color,
        width=w,
    )
    stroke(d, (left, CANVAS * 0.55), (right, CANVAS * 0.55), color, w)
    return img


def draw_mark(color):
    """加水印：照片框 + 两条斜向水印笔画"""
    img = new_img()
    d = ImageDraw.Draw(img)
    w = int(CANVAS * 0.085)
    left, right = CANVAS * 0.12, CANVAS * 0.88
    top, bottom = CANVAS * 0.18, CANVAS * 0.82
    d.rounded_rectangle([left, top, right, bottom], radius=int(CANVAS * 0.07), outline=color, width=w)
    for fx in (0.28, 0.53):
        stroke(d, (CANVAS * fx, CANVAS * 0.68), (CANVAS * (fx + 0.19), CANVAS * 0.42), color, w)
    return img


def draw_compass(color):
    """发现：罗盘"""
    img = new_img()
    d = ImageDraw.Draw(img)
    w = int(CANVAS * 0.085)
    pad = CANVAS * 0.13
    d.ellipse([pad, pad, CANVAS - pad, CANVAS - pad], outline=color, width=w)
    c = CANVAS / 2
    d.polygon(
        [
            (c + CANVAS * 0.20, c - CANVAS * 0.20),
            (c + CANVAS * 0.045, c + CANVAS * 0.045),
            (c - CANVAS * 0.20, c + CANVAS * 0.20),
            (c - CANVAS * 0.045, c - CANVAS * 0.045),
        ],
        fill=color,
    )
    return img


def draw_dots(color):
    """更多资源：四点"""
    img = new_img()
    d = ImageDraw.Draw(img)
    r = CANVAS * 0.115
    for (fx, fy) in ((0.33, 0.33), (0.67, 0.33), (0.33, 0.67), (0.67, 0.67)):
        cx, cy = CANVAS * fx, CANVAS * fy
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=color)
    return img


def save(img, name):
    path = os.path.join(OUT_DIR, name)
    img.resize((SIZE, SIZE), Image.LANCZOS).save(path, 'PNG', optimize=True)
    print('%s  %d bytes' % (os.path.normpath(path), os.path.getsize(path)))


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for fn, key in (
        (draw_toolbox, 'tool'),
        (draw_mark, 'watermark'),
        (draw_compass, 'discover'),
        (draw_dots, 'more'),
    ):
        save(fn(GRAY), key + '.png')
        save(fn(RED), key + '-active.png')


if __name__ == '__main__':
    main()
