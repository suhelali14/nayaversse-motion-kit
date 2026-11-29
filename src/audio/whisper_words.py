"""Word times for captions with faster-whisper, run by motion-kit transcribe.

Reads job.json: { wav (16 kHz mono), out, model, lang, prompt }. Uses the GPU when it works (on
Windows it adds pip-installed CUDA DLL folders first), the CPU otherwise. Reads the samples itself,
so faster-whisper's own decoder (and its PyAV version) is never needed.
"""
import glob
import json
import os
import sys
import wave

import numpy as np
from faster_whisper import WhisperModel

job = json.load(open(sys.argv[1], encoding='utf-8'))


def load(name):
    try:
        base = os.path.join(sys.prefix, 'Lib', 'site-packages', 'nvidia')
        for d in glob.glob(os.path.join(base, '*', 'bin')):
            os.add_dll_directory(d)
            os.environ['PATH'] = d + os.pathsep + os.environ['PATH']
        m = WhisperModel(name, device='cuda', compute_type='float16')
        list(m.transcribe(np.zeros(16000, dtype=np.float32), language='en')[0])
        return m, 'gpu'
    except Exception:  # noqa: BLE001
        return WhisperModel(name, device='cpu', compute_type='int8'), 'cpu'


with wave.open(job['wav']) as wf:
    audio = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
model, device = load(job.get('model') or 'small')
segs, info = model.transcribe(audio, language=job.get('lang') or None, word_timestamps=True, initial_prompt=job.get('prompt') or None, beam_size=5)
words = []
for s in segs:
    for w in s.words or []:
        text = w.word.strip()
        if text:
            words.append({'w': text, 't': round(w.start, 3), 'd': round(max(0.05, w.end - w.start), 3), 'p': round(w.probability, 2)})
json.dump(words, open(job['out'], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(json.dumps({'words': len(words), 'device': device, 'lang': info.language}))
