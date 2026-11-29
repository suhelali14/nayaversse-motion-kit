"""motion-kit matte: the person cut out of every footage frame, with no ML model.

Four classical cues, combined in GrabCut (OpenCV):
  1. Where the person is: the face is tracked with OpenCV's Haar cascades (frontal and profile),
     outliers dropped, gaps interpolated, the path smoothed; each frame gets a head-and-body shape.
     GrabCut decides edges only inside it. (Or give the shape: --prior prior.json.)
  2. What does not belong to the background: when the camera moves (handheld, a selfie), the
     background is lined up between frames (ORB features + RANSAC homography, fitted outside the
     person), a clean background plate is rebuilt as the median of the aligned frames, and pixels
     that differ from it are the person. On a still camera this cue is skipped (the person would be
     in the plate).
  3. Colour: GrabCut's colour models, carried from frame to frame.
  4. Time: each frame starts from the previous matte; a 3-frame blend smooths the result.
Then the body is kept (the largest piece plus pieces reaching the bottom edge), holes filled, the
edge refined against the full-size frame (guided filter) and tightened so no dark fringe shows.

Runs on every CPU core: the frames are split into stretches, each matted on its own core.

Writes <footage>/matte/00000.png ...: black pixels whose alpha is the person (RGBA, small files).
  python matte.py <footage dir> [--prior auto|none|prior.json] [--box x0,y0,x1,y1] [--motion auto|on|off]
                  [--only 0,120,400] [--workers N]
"""
import json
import os
import sys
import tempfile
from multiprocessing import Pool, cpu_count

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
    inv = (1 - keep).astype(np.uint8)
    ff = inv.copy()
    cv2.floodFill(ff, np.zeros((h + 2, m.shape[1] + 2), np.uint8), (0, 0), 2)
    keep[ff == 1] = 1
    return keep


def ker(r):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def frame_path(src, i):
    return os.path.join(src, f'{i:05d}.jpg')


def track_face(src, frames, w, h, step=5):
    """Face centre and width per frame (half-size pixels), from Haar detections every `step` frames."""
    casc = [cv2.CascadeClassifier(cv2.data.haarcascades + n) for n in
            ('haarcascade_frontalface_default.xml', 'haarcascade_frontalface_alt2.xml', 'haarcascade_profileface.xml')]
    det = {}
    for i in range(0, frames, step):
        g = cv2.equalizeHist(cv2.cvtColor(cv2.resize(cv2.imread(frame_path(src, i)), (w, h)), cv2.COLOR_BGR2GRAY))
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
    allc = np.array([f for v in det.values() for f in v])
    cur = np.median(allc, axis=0)
    keep = {}
    for i in sorted(det):
        best = min(det[i], key=lambda f: np.hypot(f[0] - cur[0], f[1] - cur[1]))
        if np.hypot(best[0] - cur[0], best[1] - cur[1]) < 0.9 * max(cur[2], best[2]) and 0.6 < best[2] / cur[2] < 1.6:
            keep[i] = np.array(best)
            cur = 0.6 * cur + 0.4 * keep[i]
    if not keep:
        keep = {0: np.median(allc, axis=0)}
    ks = sorted(keep)
    path = np.array([np.interp(range(frames), ks, [keep[k][j] for k in ks]) for j in range(3)]).T
    pad = np.pad(path, ((7, 7), (0, 0)), mode='edge')
    return np.stack([np.convolve(pad[:, j], np.ones(15) / 15, mode='valid') for j in range(3)], axis=1)


def prior_from_file(file, frames, w, h):
    keys = sorted(json.load(open(file, encoding='utf-8')), key=lambda k: k['frame'])
    fr = [k['frame'] for k in keys]
    return np.array([np.interp(range(frames), fr, [k[n] * (w if n != 'cy' else h) for k in keys]) for n in ('cx', 'cy', 's')]).T


def shape_masks(cx, cy, s, w, h):
    """sure-person core and probable-person shape from a face centre and width."""
    sure = np.zeros((h, w), np.uint8)
    prob = np.zeros((h, w), np.uint8)
    cv2.ellipse(sure, (int(cx), int(cy)), (int(0.32 * s), int(0.42 * s)), 0, 0, 360, 1, -1)
    cv2.ellipse(prob, (int(cx), int(cy - 0.12 * s)), (int(0.78 * s), int(1.0 * s)), 0, 0, 360, 1, -1)
    neck = cy + 0.55 * s
    core = np.array([[cx - 0.35 * s, neck + 0.4 * s], [cx + 0.35 * s, neck + 0.4 * s], [cx + 1.1 * s, h], [cx - 1.1 * s, h]], np.int32)
    torso = np.array([[cx - 0.7 * s, neck], [cx + 0.7 * s, neck], [cx + 1.6 * s, neck + 0.9 * s], [cx + 2.4 * s, h], [cx - 2.4 * s, h], [cx - 1.6 * s, neck + 0.9 * s]], np.int32)
    cv2.fillPoly(sure, [core], 1)
    cv2.fillPoly(prob, [torso], 1)
    return sure, prob


def background_motion(src, frames, path, qw, qh):
    """Homographies (frame -> reference) fitted outside the person, at quarter size, and how much the camera moves."""
    orb = cv2.ORB_create(1500)
    bf = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True)
    ref = frames // 2

    def feats(i):
        g = cv2.cvtColor(cv2.resize(cv2.imread(frame_path(src, i)), (qw, qh), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
        mask = np.full((qh, qw), 255, np.uint8)
        if path is not None:
            cx, cy, s = path[i] / 2
            _, prob = shape_masks(cx, cy, s, qw, qh)
            mask[cv2.dilate(prob, ker(max(2, int(0.3 * s)))) == 1] = 0
        return orb.detectAndCompute(g, mask)

    kr, dr = feats(ref)
    Hs, moves = [], []
    corners = np.float32([[0, 0], [qw, 0], [qw, qh], [0, qh]]).reshape(-1, 1, 2)
    for i in range(frames):
        H = np.eye(3)
        if i != ref and dr is not None:
            k, d = feats(i)
            if d is not None and len(k) > 12:
                m = sorted(bf.match(d, dr), key=lambda x: x.distance)[:400]
                if len(m) > 12:
                    a = np.float32([k[x.queryIdx].pt for x in m]).reshape(-1, 1, 2)
                    b = np.float32([kr[x.trainIdx].pt for x in m]).reshape(-1, 1, 2)
                    Hf, inl = cv2.findHomography(a, b, cv2.RANSAC, 3.0)
                    if Hf is not None and inl is not None and inl.sum() > 15:
                        H = Hf
        Hs.append(H)
        moves.append(float(np.abs(cv2.perspectiveTransform(corners, H) - corners).mean()))
    return np.array(Hs), float(np.median(moves)) / qw


def build_plate(src, frames, Hs, qw, qh, step=3):
    stack, valid = [], []
    for i in range(0, frames, step):
        img = cv2.resize(cv2.imread(frame_path(src, i)), (qw, qh), interpolation=cv2.INTER_AREA)
        stack.append(cv2.warpPerspective(img, Hs[i], (qw, qh), borderValue=(0, 0, 0)))
        valid.append(cv2.warpPerspective(np.ones((qh, qw), np.uint8), Hs[i], (qw, qh)))
    stack = np.array(stack, np.float32)
    valid = np.array(valid, bool)
    stack[~valid] = np.nan
    plate = np.nanmedian(stack, axis=0)
    have = ~np.isnan(plate).any(axis=2)
    return np.nan_to_num(plate).astype(np.uint8), have.astype(np.uint8)


def matte_stretch(job):
    """One core's stretch of frames: raw half-size mattes, seeded frame to frame, written as PNG."""
    src, start, stop, w, h, box, iters, path, Hs, plate_file, tmp = job
    plate, have = (None, None)
    if plate_file:
        z = np.load(plate_file)
        plate, have = z['plate'], z['have']
    qw, qh = w // 2, h // 2
    prev, bgd, fgd = None, np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    for i in range(start, stop):
        img = cv2.imread(frame_path(src, i))
        small = cv2.bilateralFilter(cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA), 5, 30, 5)
        diff = None
        if plate is not None:
            Hi = np.linalg.inv(Hs[i])
            pl = cv2.warpPerspective(plate, Hi, (qw, qh))
            ok = cv2.warpPerspective(have, Hi, (qw, qh))
            q = cv2.resize(img, (qw, qh), interpolation=cv2.INTER_AREA)
            d = np.abs(cv2.cvtColor(q, cv2.COLOR_BGR2LAB).astype(np.int16) - cv2.cvtColor(pl, cv2.COLOR_BGR2LAB).astype(np.int16)).astype(np.float32)
            d = cv2.GaussianBlur(d[..., 0] * 0.5 + d[..., 1] + d[..., 2], (0, 0), 2)
            d[ok == 0] = -1
            diff = cv2.resize(d, (w, h), interpolation=cv2.INTER_LINEAR)
        if path is not None:
            cx, cy, fs = path[i]
            sure, prob = shape_masks(cx, cy, fs, w, h)
            grow = cv2.dilate(prob, ker(max(3, int(0.25 * fs))))
            mask = np.full((h, w), cv2.GC_BGD, np.uint8)
            mask[grow == 1] = cv2.GC_PR_BGD
            mask[prob == 1] = cv2.GC_PR_FGD
            if prev is not None:
                mask[(prev == 1) & (grow == 1)] = cv2.GC_PR_FGD
            if diff is not None:
                # positive evidence only: what differs from the background plate is probably the person;
                # matching the plate never forces background (a pale shirt can match a pale wall)
                mask[(grow == 1) & (diff > 24)] = cv2.GC_PR_FGD
                mask[(grow == 0) & (diff > 40)] = cv2.GC_PR_BGD
            mask[sure == 1] = cv2.GC_FGD
            cv2.grabCut(small, mask, None, bgd, fgd, iters if prev is not None else 4, cv2.GC_INIT_WITH_MASK)
        elif prev is None:
            mask = np.zeros((h, w), np.uint8)
            rect = (int(box[0] * w), int(box[1] * h), int((box[2] - box[0]) * w), int((box[3] - box[1]) * h) - 1)
            cv2.grabCut(small, mask, rect, bgd, fgd, 5, cv2.GC_INIT_WITH_RECT)
        else:
            mask = np.full((h, w), cv2.GC_BGD, np.uint8)
            mask[cv2.dilate(prev, ker(14)) == 1] = cv2.GC_PR_BGD
            mask[prev == 1] = cv2.GC_PR_FGD
            mask[cv2.erode(prev, ker(6)) == 1] = cv2.GC_FGD
            cv2.grabCut(small, mask, None, bgd, fgd, iters, cv2.GC_INIT_WITH_MASK)
        m = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 1, 0).astype(np.uint8)
        m = keep_body(cv2.morphologyEx(m, cv2.MORPH_OPEN, ker(2)))
        prev = m
        cv2.imwrite(os.path.join(tmp, f'{i:05d}.png'), m * 255)
    return stop - start


def refine(job):
    """Full-size edge for one frame: a 3-frame blend, guided by the frame itself, tightened."""
    src, i, frames, tmp, out, W, H = job
    stack = [cv2.imread(os.path.join(tmp, f'{k:05d}.png'), cv2.IMREAD_GRAYSCALE).astype(np.float32) / 255
             for k in (i - 1, i, i + 1) if 0 <= k < frames and os.path.exists(os.path.join(tmp, f'{k:05d}.png'))]
    soft = sum(stack) / len(stack)
    gray = cv2.cvtColor(cv2.imread(frame_path(src, i)), cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
    a = guided(gray, cv2.resize(soft, (W, H), interpolation=cv2.INTER_LINEAR), 17, 1e-3)
    a = np.clip((a - 0.12) / 0.8, 0, 1)
    rgba = np.zeros((H, W, 4), np.uint8)
    rgba[..., 3] = (a * 255).astype(np.uint8)
    cv2.imwrite(os.path.join(out, f'{i:05d}.png'), rgba, [cv2.IMWRITE_PNG_COMPRESSION, 6])
    return i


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
    # GrabCut needs a few hundred MB per process: six at most unless asked
    workers = int(opt.get('workers', max(1, min(6, cpu_count() - 1))))
    out = os.path.join(src, 'matte')
    os.makedirs(out, exist_ok=True)
    H0, W0 = cv2.imread(frame_path(src, 0)).shape[:2]
    h, w = H0 // 2, W0 // 2
    path = None
    if prior_mode == 'auto':
        path = track_face(src, frames, w, h)
        print('face track:', 'found' if path is not None else 'no face, box only', flush=True)
    elif prior_mode not in ('none', ''):
        path = prior_from_file(prior_mode, frames, w, h)
    tmp = tempfile.mkdtemp(prefix='mk-matte-')
    plate_file = None
    Hs = None
    motion = opt.get('motion', 'auto')
    if motion != 'off':
        Hs, move = background_motion(src, frames, path, w // 2, h // 2)
        print(f'camera movement: {move * 100:.1f}% of the width', flush=True)
        if motion == 'on' or move > 0.015:
            plate, have = build_plate(src, frames, Hs, w // 2, h // 2)
            plate_file = os.path.join(tmp, 'plate.npz')
            np.savez(plate_file, plate=plate, have=have)
            cv2.imwrite(os.path.join(out, 'plate.jpg'), plate)
            print('moving camera: background plate rebuilt, used as a cue', flush=True)
    todo = list(range(frames)) if only is None else list(range(max(only) + 1))
    n = len(todo)
    k = max(1, min(workers, n // 12 or 1))
    cuts = [round(j * n / k) for j in range(k + 1)]
    jobs = [(src, cuts[j], cuts[j + 1], w, h, box, iters, path, Hs, plate_file, tmp) for j in range(k)]
    done = 0
    with Pool(k) as pool:
        for c in pool.imap_unordered(matte_stretch, jobs):
            done += c
            print(f'matte {done}/{n}', flush=True)
        want = todo if only is None else [i for i in only if i < n]
        for _ in pool.imap_unordered(refine, [(src, i, n, tmp, out, W0, H0) for i in want], chunksize=8):
            pass
    json.dump({'frames': len(want), 'box': box, 'prior': prior_mode, 'engine': 'grabcut', 'plate': bool(plate_file)}, open(os.path.join(out, 'matte.json'), 'w'))
    if only is None:
        meta['matte'] = 'matte/'
        json.dump(meta, open(os.path.join(src, 'footage.json'), 'w', encoding='utf-8'), indent=1)
    print(json.dumps({'frames': len(want), 'plate': bool(plate_file)}))


if __name__ == '__main__':
    main()
