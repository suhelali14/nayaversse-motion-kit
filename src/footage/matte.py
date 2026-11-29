"""motion-kit matte: the person cut out of every footage frame, with no ML model.

GrabCut (OpenCV) at half size: the first frame starts from a box around the person, every later
frame from the previous frame's matte (sure person inside it, sure background well outside it) and
the previous colour models, so the matte follows the person instead of jumping. Then: keep the body
(the largest piece, plus pieces that reach the bottom edge, like a raised hand), fill holes, a
3-frame temporal blend, a guided-filter refine at full size against the frame itself (hair and
edges follow the picture), and a slight tighten so no dark fringe shows over text.

A spatial prior keeps GrabCut on the person when the background is busy (a mirror, a room full of
things): the face is tracked with OpenCV's classic face detector (Haar cascades, frontal and profile),
outliers dropped, gaps interpolated and the path smoothed; from it each frame gets a head-and-body
shape. GrabCut decides the edges by colour only inside that shape. An assistant can give the shape
itself instead (--prior prior.json: [{"frame": 0, "cx": 0.5, "cy": 0.4, "s": 0.16}, ...], the face
centre and width as fractions of the frame width/height).

Writes <footage>/matte/00000.png ...: black pixels whose alpha is the person (RGBA, small files).
  python matte.py <footage dir> [--prior auto|none|prior.json] [--box x0,y0,x1,y1] [--only 0,120,400]
"""
import json
import os
import sys

import cv2
import numpy as np


def guided(I, p, r, eps):
    mean = lambda x: cv2.boxFilter(x, cv2.CV_32F, (r, r))
    mI, mp = mean(I), mean(p)
    cov = mean(I * p) - mI * mp
    var = mean(I * I) - mI * mI
    a = cov / (var + eps)
    b = mp - a * mI
    return mean(a) * I + mean(b)


def keep_body(m):
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m, 8)
    if n <= 1:
        return m
    h = m.shape[0]
    big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    keep = np.zeros_like(m)
    for i in range(1, n):
        x, y, w, hh, area = stats[i]
        if i == big or (y + hh >= h - 2 and area > 0.002 * m.size):
            keep[lab == i] = 1
    # fill holes: background not connected to the border is person
    inv = (1 - keep).astype(np.uint8)
    ff = inv.copy()
    mask = np.zeros((h + 2, m.shape[1] + 2), np.uint8)
    cv2.floodFill(ff, mask, (0, 0), 2)
    keep[ff == 1] = 1
    return keep


def track_face(src, frames, w, h, step=5):
    """Face centre and width per frame (half-size pixels), from Haar detections every `step` frames."""
    casc = [cv2.CascadeClassifier(cv2.data.haarcascades + n) for n in
            ('haarcascade_frontalface_default.xml', 'haarcascade_frontalface_alt2.xml', 'haarcascade_profileface.xml')]
    det = {}
    for i in range(0, frames, step):
        g = cv2.equalizeHist(cv2.cvtColor(cv2.resize(cv2.imread(os.path.join(src, f'{i:05d}.jpg')), (w, h)), cv2.COLOR_BGR2GRAY))
        found = []
        for k, c in enumerate(casc):
            f = list(c.detectMultiScale(g, 1.1, 4, minSize=(w // 8, w // 8)))
            if k == 2:
                f += [(w - x - ww, y, ww, hh) for x, y, ww, hh in c.detectMultiScale(cv2.flip(g, 1), 1.1, 4, minSize=(w // 8, w // 8))]
            found += [(x + ww / 2, y + hh / 2, ww) for x, y, ww, hh in f]
        if found:
            det[i] = found
    if not det:
        return None
    # robust path: start from the median of all detections, keep detections near the running path
    allc = np.array([f for v in det.values() for f in v])
    med = np.median(allc, axis=0)
    keep = {}
    cur = med
    for i in sorted(det):
        best = min(det[i], key=lambda f: np.hypot(f[0] - cur[0], f[1] - cur[1]))
        if np.hypot(best[0] - cur[0], best[1] - cur[1]) < 0.9 * max(cur[2], best[2]) and 0.6 < best[2] / cur[2] < 1.6:
            keep[i] = np.array(best)
            cur = 0.6 * cur + 0.4 * keep[i]
    if not keep:
        keep = {0: med}
    ks = sorted(keep)
    path = np.array([np.interp(range(frames), ks, [keep[k][j] for k in ks]) for j in range(3)]).T
    kernel = np.ones(15) / 15
    pad = np.pad(path, ((7, 7), (0, 0)), mode='edge')
    return np.stack([np.convolve(pad[:, j], kernel, mode='valid') for j in range(3)], axis=1)


def prior_from_file(file, frames, w, h):
    keys = sorted(json.load(open(file, encoding='utf-8')), key=lambda k: k['frame'])
    fr = [k['frame'] for k in keys]
    return np.array([np.interp(range(frames), fr, [k[n] * (w if n != 'cy' else h) for k in keys]) for n in ('cx', 'cy', 's')]).T


def shape_masks(cx, cy, s, w, h):
    """sure-person core, probable person and probable-background rings from a face centre and width."""
    sure = np.zeros((h, w), np.uint8)
    prob = np.zeros((h, w), np.uint8)
    cv2.ellipse(sure, (int(cx), int(cy)), (int(0.32 * s), int(0.42 * s)), 0, 0, 360, 1, -1)
    cv2.ellipse(prob, (int(cx), int(cy - 0.12 * s)), (int(0.78 * s), int(1.0 * s)), 0, 0, 360, 1, -1)
    neck = cy + 0.55 * s
    torso_core = np.array([[cx - 0.35 * s, neck + 0.4 * s], [cx + 0.35 * s, neck + 0.4 * s], [cx + 1.1 * s, h], [cx - 1.1 * s, h]], np.int32)
    torso = np.array([[cx - 0.7 * s, neck], [cx + 0.7 * s, neck], [cx + 1.6 * s, neck + 0.9 * s], [cx + 2.4 * s, h], [cx - 2.4 * s, h], [cx - 1.6 * s, neck + 0.9 * s]], np.int32)
    cv2.fillPoly(sure, [torso_core], 1)
    cv2.fillPoly(prob, [torso], 1)
    return sure, prob


def main():
    args = sys.argv[1:]
    src = args[0]
    opt = {args[i][2:]: args[i + 1] for i in range(1, len(args) - 1, 2) if args[i].startswith('--')}
    meta = json.load(open(os.path.join(src, 'footage.json'), encoding='utf-8'))
    frames = meta['frames']
    box = [float(v) for v in opt.get('box', '0.12,0.18,0.88,1.0').split(',')]
    prior_mode = opt.get('prior', 'auto')
    only = [int(v) for v in opt['only'].split(',')] if 'only' in opt else None
    iters = int(opt.get('iters', 2))
    out = os.path.join(src, 'matte')
    os.makedirs(out, exist_ok=True)
    first = cv2.imread(os.path.join(src, '00000.jpg'))
    H, W = first.shape[:2]
    h, w = H // 2, W // 2
    ker = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    prev, bgd, fgd = None, np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    path = None
    if prior_mode == 'auto':
        path = track_face(src, frames, w, h)
        print('face track:', 'found' if path is not None else 'no face, box only', flush=True)
    elif prior_mode not in ('none', ''):
        path = prior_from_file(prior_mode, frames, w, h)
    raw = {}
    todo = range(frames) if only is None else range(max(only) + 1)
    for i in todo:
        img = cv2.imread(os.path.join(src, f'{i:05d}.jpg'))
        small = cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA)
        small = cv2.bilateralFilter(small, 5, 30, 5)
        if path is not None:
            cx, cy, fs = path[i]
            sure, prob = shape_masks(cx, cy, fs, w, h)
            grow = cv2.dilate(prob, ker(max(3, int(0.25 * fs))))
            mask = np.full((h, w), cv2.GC_BGD, np.uint8)
            mask[grow == 1] = cv2.GC_PR_BGD
            mask[prob == 1] = cv2.GC_PR_FGD
            if prev is not None:
                mask[(prev == 1) & (grow == 1)] = cv2.GC_PR_FGD
            mask[sure == 1] = cv2.GC_FGD
            cv2.grabCut(small, mask, None, bgd, fgd, iters if prev is not None else 5, cv2.GC_INIT_WITH_MASK)
        elif prev is None:
            mask = np.zeros((h, w), np.uint8)
            rect = (int(box[0] * w), int(box[1] * h), int((box[2] - box[0]) * w), int((box[3] - box[1]) * h) - 1)
            cv2.grabCut(small, mask, rect, bgd, fgd, 5, cv2.GC_INIT_WITH_RECT)
        else:
            sure = cv2.erode(prev, ker(6))
            maybe = cv2.dilate(prev, ker(14))
            mask = np.full((h, w), cv2.GC_BGD, np.uint8)
            mask[maybe == 1] = cv2.GC_PR_BGD
            mask[prev == 1] = cv2.GC_PR_FGD
            mask[sure == 1] = cv2.GC_FGD
            cv2.grabCut(small, mask, None, bgd, fgd, iters, cv2.GC_INIT_WITH_MASK)
        m = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 1, 0).astype(np.uint8)
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, ker(2))
        m = keep_body(m)
        prev = m
        raw[i] = m
        if only is None or i in only:
            pass
        if i % 50 == 0:
            print(f'matte {i}/{frames}', flush=True)
    keys = sorted(raw)
    want = keys if only is None else [k for k in only if k in raw]
    for i in want:
        stack = [raw[k].astype(np.float32) for k in (i - 1, i, i + 1) if k in raw]
        soft = sum(stack) / len(stack)
        img = cv2.imread(os.path.join(src, f'{i:05d}.jpg'))
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
        a = cv2.resize(soft, (W, H), interpolation=cv2.INTER_LINEAR)
        a = guided(gray, a, 17, 1e-3)
        a = np.clip((a - 0.12) / 0.8, 0, 1)
        rgba = np.zeros((H, W, 4), np.uint8)
        rgba[..., 3] = (a * 255).astype(np.uint8)
        cv2.imwrite(os.path.join(out, f'{i:05d}.png'), rgba, [cv2.IMWRITE_PNG_COMPRESSION, 6])
    json.dump({'frames': len(want), 'box': box, 'prior': prior_mode, 'engine': 'grabcut'}, open(os.path.join(out, 'matte.json'), 'w'))
    if only is None:
        meta['matte'] = 'matte/'
        json.dump(meta, open(os.path.join(src, 'footage.json'), 'w', encoding='utf-8'), indent=1)
    print(json.dumps({'frames': len(want)}))


if __name__ == '__main__':
    main()
