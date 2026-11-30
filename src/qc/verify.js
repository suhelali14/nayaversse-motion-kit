// Checks a finished video before anyone sees it: size, frame rate, frame count, colour tags, black
// or frozen stretches, and the sound's loudness and true peak.
import { countFrames, run } from '../render/ffmpeg.js';
import { measure } from '../audio/mix.js';

export async function verify(file, { expect = {} } = {}) {
  const head = await run(['-i', file]);
  const s = head.stderr;
  const v = s.match(/Video: (\w+).*?, (\w+)\(([^)]*)\).*?, (\d+)x(\d+)/);
  // the nominal rate (tbr); the average ("fps") is skewed when the container's duration is short
  const fps = +(s.match(/Video:.*?([\d.]+) tbr/) || s.match(/Video:.*?([\d.]+) fps/) || [])[1] || null;
  const dur = s.match(/Duration: (\d+):(\d+):([\d.]+)/);
  const frames = await countFrames(file);
  const report = {
    file,
    codec: v?.[1] || null,
    pixelFormat: v?.[2] || null,
    colour: v?.[3] || null,
    width: v ? +v[4] : null,
    height: v ? +v[5] : null,
    fps,
    // the picture's length (frames / rate); the container's figure can be a few frames short
    duration: frames && fps ? +(frames / fps).toFixed(3) : dur ? +dur[1] * 3600 + +dur[2] * 60 + +dur[3] : null,
    frames,
    audio: /Audio:/.test(s),
    problems: [],
  };
  if (!/bt709/.test(report.colour || '')) report.problems.push('no BT.709 colour tags: players may show it darker or shifted');
  const scan = await run(['-i', file, '-vf', 'blackdetect=d=0.25:pix_th=0.06,freezedetect=n=0.002:d=1.5', '-an', '-f', 'null', '-']);
  for (const m of scan.stderr.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)) report.problems.push(`black from ${(+m[1]).toFixed(2)} s to ${(+m[2]).toFixed(2)} s`);
  const fs = [...scan.stderr.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => +m[1]);
  const fe = [...scan.stderr.matchAll(/freeze_end: ([\d.]+)/g)].map((m) => +m[1]);
  // a still picture is a fault only when it lasts (3 s or more mid-film); a hold that runs to the end is the end card
  report.notes = [];
  fs.forEach((a, i) => {
    const end = fe[i] ?? report.duration ?? a;
    const toEnd = fe[i] == null || (report.duration && report.duration - fe[i] < 0.1);
    const len = end - a;
    const what = `still from ${a.toFixed(2)} s${fe[i] ? ` to ${fe[i].toFixed(2)} s` : ' to the end'}`;
    if (toEnd ? len > 4.5 : len >= 3) report.problems.push(`frozen: ${what}`);
    else if (!toEnd) report.notes.push(what);
  });
  if (report.audio) {
    report.loudness = await measure(file);
    if (report.loudness.truePeak > -1) report.problems.push(`true peak ${report.loudness.truePeak} dBTP is above -1 dBTP`);
  }
  for (const [k, want] of Object.entries(expect)) {
    if (report[k] != null && want != null && Math.abs(report[k] - want) > (k === 'duration' ? 0.1 : 0)) report.problems.push(`${k} is ${report[k]}, expected ${want}`);
  }
  report.ok = report.problems.length === 0;
  return report;
}
