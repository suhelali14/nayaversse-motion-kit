// motion-kit matte: the person cut out of prepared footage, with no ML model (GrabCut in OpenCV,
// steered by a face-tracked head-and-body shape). Needs Python with opencv-python and numpy.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** A Python that has OpenCV: MOTION_KIT_PYTHON, then python, python3, py -3. */
export function opencvPython() {
  const tries = [process.env.MOTION_KIT_PYTHON && [process.env.MOTION_KIT_PYTHON], ['python'], ['python3'], ['py', '-3']].filter(Boolean);
  for (const [cmd, ...pre] of tries) {
    const r = spawnSync(cmd, [...pre, '-c', 'import cv2, numpy'], { windowsHide: true, stdio: 'ignore', timeout: 30_000 });
    if (r.status === 0) return [cmd, ...pre];
  }
  return null;
}

/**
 * matte(footageDir, { prior = 'auto', box, log }) -> { frames }
 *   prior: 'auto' (track the face), 'none' (box only), or a JSON file of keyframes
 *   [{ "frame": 0, "cx": 0.5, "cy": 0.4, "s": 0.16 }] (face centre and width, fractions of the frame)
 * Writes footageDir/matte/00000.png ... and marks footage.json, so loadFootage().cut() can use it.
 */
export function matte(footageDir, { prior = 'auto', box = null, log = () => {} } = {}) {
  const dir = path.resolve(footageDir);
  if (!fs.existsSync(path.join(dir, 'footage.json'))) throw new Error(`${dir} is not prepared footage: run "motion-kit footage" first.`);
  const py = opencvPython();
  if (!py) throw new Error('Cutting the person out needs Python with OpenCV: install Python, then run "pip install opencv-python numpy".');
  const [cmd, ...pre] = py;
  const args = [...pre, path.join(HERE, 'matte.py'), dir, '--prior', String(prior), ...(box ? ['--box', box.join(',')] : [])];
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let last = '', err = '';
    p.stdout.on('data', (d) => { const s = String(d); last = s.trim().split('\n').pop(); for (const l of s.split('\n')) if (/^matte \d+/.test(l)) log(l.trim()); });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => {
      if (code !== 0) return reject(new Error(`Cutting out failed: ${err.trim().split('\n').slice(-2).join(' ')}`));
      try { resolve(JSON.parse(last)); } catch { resolve({ frames: null }); }
    });
  });
}
