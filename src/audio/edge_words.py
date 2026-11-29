"""Speak with Microsoft's neural voices through edge-tts and keep the time of every word.

The edge-tts command line only reports sentence boundaries; the library reports words when asked
(boundary="WordBoundary"). Called by tts.js:
    python edge_words.py job.json
job.json: {"text": "...", "voice": "hi-IN-SwaraNeural", "rate": "+0%", "mp3": "out.mp3", "words": "out.words.json"}
Text arrives in a file, never on the command line, so nothing in it can be read as a command.
"""
import json
import sys

import edge_tts


def main(job_path):
    with open(job_path, encoding="utf-8") as f:
        job = json.load(f)
    communicate = edge_tts.Communicate(job["text"], job["voice"], rate=job.get("rate", "+0%"), boundary="WordBoundary")
    words = []
    with open(job["mp3"], "wb") as audio:
        for chunk in communicate.stream_sync():
            if chunk["type"] == "audio":
                audio.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                # offsets and durations are in 100-nanosecond ticks
                words.append({"w": chunk["text"], "t": round(chunk["offset"] / 1e7, 3), "d": round(chunk["duration"] / 1e7, 3)})
    with open(job["words"], "w", encoding="utf-8") as f:
        json.dump(words, f, ensure_ascii=False)


if __name__ == "__main__":
    main(sys.argv[1])
