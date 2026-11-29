// doctor: what this machine is, which tier it falls in, and what a render will cost here.
//
// The output differs by machine only in how long it takes and how far quality is pushed (resolution,
// motion-blur samples, effects), never in what the film is: every tier renders the same page.
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { hardwareEncoder, version as ffmpegVersion } from '../render/ffmpeg.js';

const GB = 1024 ** 3;

/** NVIDIA GPUs from nvidia-smi: [{ name, vramGB, driver }], or [] when there is none. */
function nvidia() {
  const r = spawnSync('nvidia-smi', ['--query-gpu=name,memory.total,driver_version', '--format=csv,noheader,nounits'], { windowsHide: true, encoding: 'utf8', timeout: 8000 });
  if (r.status !== 0 || !r.stdout) return [];
  return r.stdout.trim().split('\n').map((l) => {
    const [name, mem, driver] = l.split(',').map((x) => x.trim());
    return { name, vramGB: Math.round((+mem / 1024) * 10) / 10, driver, vendor: 'nvidia' };
  });
}

/** Other graphics adapters, by name only (their memory is not reported reliably). */
function otherGpus() {
  if (process.platform === 'win32') {
    const r = spawnSync('powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name'], { windowsHide: true, encoding: 'utf8', timeout: 15000 });
    return (r.stdout || '').split('\n').map((s) => s.trim()).filter(Boolean).map((name) => ({ name, vramGB: null, vendor: /nvidia/i.test(name) ? 'nvidia' : /amd|radeon/i.test(name) ? 'amd' : /intel/i.test(name) ? 'intel' : 'other' }));
  }
  if (process.platform === 'darwin') {
    const r = spawnSync('system_profiler', ['SPDisplaysDataType'], { windowsHide: true, encoding: 'utf8', timeout: 15000 });
    const names = [...(r.stdout || '').matchAll(/Chipset Model: (.+)/g)].map((m) => m[1].trim());
    // Apple silicon shares system memory with the GPU
    return names.map((name) => ({ name, vramGB: /apple/i.test(name) ? Math.round(os.totalmem() / GB / 2) : null, vendor: /apple/i.test(name) ? 'apple' : 'other' }));
  }
  const r = spawnSync('sh', ['-c', 'lspci 2>/dev/null | grep -Ei "vga|3d"'], { windowsHide: true, encoding: 'utf8', timeout: 8000 });
  return (r.stdout || '').split('\n').filter(Boolean).map((l) => ({ name: l.replace(/^.*?: /, ''), vramGB: null, vendor: /nvidia/i.test(l) ? 'nvidia' : /amd|ati/i.test(l) ? 'amd' : /intel/i.test(l) ? 'intel' : 'other' }));
}

export function probeHardware() {
  const cpus = os.cpus();
  const nv = nvidia();
  const gpus = nv.length ? nv : otherGpus();
  return {
    os: `${os.platform()} ${os.release()} ${os.arch()}`,
    cpu: cpus[0]?.model?.trim() || 'unknown',
    cores: cpus.length,
    ramGB: Math.round((os.totalmem() / GB) * 10) / 10,
    freeGB: Math.round((os.freemem() / GB) * 10) / 10,
    gpus,
  };
}

/**
 * The tier: what this machine renders by default. Anyone can override any default.
 *   lite      under 8 GB RAM or under 4 cores: 1080p drafts and standard renders, one worker
 *   standard  8 GB+, no strong GPU: 1080p with motion blur, 4K possible but slow
 *   creator   16 GB+ and a GPU with 6 GB+ (RTX 3050 / 4060 class): 4K masters, GPU drawing and encoding
 *   studio    32 GB+ and 12 GB+ of graphics memory: 4K masters with every effect at full samples
 */
export function tierFor(hw) {
  const best = [...hw.gpus].sort((a, b) => (b.vramGB || 0) - (a.vramGB || 0))[0];
  const vram = best?.vramGB || 0;
  const strongGpu = best && (best.vendor === 'nvidia' || best.vendor === 'apple' || best.vendor === 'amd') && vram >= 6;
  if (hw.ramGB < 7.5 || hw.cores < 4) {
    return { tier: 'lite', label: 'Lite', preset: 'standard', gl: 'software', hw: false, workers: 1, quality: 'low', note: 'Renders at 1080p with light effects, one worker. Use draft to check timing first.' };
  }
  if (hw.ramGB >= 30 && vram >= 12) {
    return { tier: 'studio', label: 'Studio', preset: 'master', gl: 'gpu', hw: true, quality: 'high', note: 'The same 4K masters as Creator, rendered faster with more workers.' };
  }
  if (hw.ramGB >= 15 && strongGpu) {
    return { tier: 'creator', label: 'Creator', preset: 'master', gl: 'gpu', hw: true, quality: 'high', note: '4K masters, drawn and encoded on the GPU. Drop to gl software if the machine overheats or shuts down under load.' };
  }
  return { tier: 'standard', label: 'Standard', preset: 'standard', gl: 'software', hw: false, quality: 'mid', note: '1080p with motion blur. 4K works, but expect several times longer.' };
}

/**
 * How long a film takes here, from a measured seconds-per-frame at 1080p with one sample.
 * Pixels scale the cost (draft 1/4, master 4x) and average shutter samples multiply it.
 */
export function estimate({ secPerFrame1080, seconds = 30, fps = 30, workers = 1, avgSamples = { draft: 1, standard: 1.6, master: 2 } }) {
  const pixels = { draft: 0.25, standard: 1, master: 4 };
  const out = {};
  for (const preset of ['draft', 'standard', 'master']) {
    const frames = seconds * fps;
    const sec = (frames * avgSamples[preset] * secPerFrame1080 * (0.35 + 0.65 * pixels[preset])) / Math.max(1, workers);
    out[preset] = Math.round((sec / 60) * 10) / 10;
  }
  return out;
}

/** The whole report: hardware, tools, tier. The benchmark is separate (it needs a page to render). */
export async function doctor() {
  const hw = probeHardware();
  const tier = tierFor(hw);
  const enc = await hardwareEncoder().catch(() => null);
  return { hw, tier, ffmpeg: ffmpegVersion(), hardwareEncoder: enc, node: process.version };
}
