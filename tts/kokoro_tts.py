"""Kokoro (local, free) narration with better pacing.
Reads JSON on stdin: {"text", "out" (.wav), "voice" (name, or [[name, weight], ...] to blend), "speed", "align" (default true)}
Also reads creators' replies aloud in the app (server/src/routes/voice.ts): fast enough on the CPU to wait for.
Writes the wav and prints JSON: {"duration", "words": [{"text", "start", "end"}]}"""
import json
import os
import sys

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

from speech_text import align, normalize, prosody, sentences

HERE = os.path.dirname(os.path.abspath(__file__))
_k = None


def engine() -> Kokoro:
    global _k
    if _k is None:
        _k = Kokoro(os.path.join(HERE, "models/kokoro-v1.0.onnx"), os.path.join(HERE, "models/voices-v1.0.bin"))
    return _k


def voice_style(v):
    """A voice name, or a weighted blend of voices (e.g. livelier mixes of two)."""
    if isinstance(v, str):
        return v
    k = engine()
    total = sum(w for _, w in v)
    return sum(k.get_voice_style(name) * (w / total) for name, w in v)


def synth(text: str, out: str, voice, speed: float = 1.0, align_words: bool = True) -> dict:
    k = engine()
    style = voice_style(voice)
    spoken = normalize(text)
    # British voices (bf_*, bm_*) need British pronunciation rules, or they sound off
    lang = "en-gb" if isinstance(voice, str) and voice.startswith("b") else "en-us"
    chunks, sr = [], 24000
    for s in sentences(spoken):
        sp, pause = prosody(s, speed)
        audio, sr = k.create(s, voice=style, speed=sp, lang=lang)
        chunks += [audio, np.zeros(int(sr * pause), dtype=audio.dtype)]
    if chunks:
        chunks[-1] = chunks[-1][: int(sr * 0.15)]  # short tail; the video adds its own scene gaps
    audio = np.concatenate(chunks) if chunks else np.zeros(1, dtype="float32")
    peak = float(np.abs(audio).max()) or 1.0
    audio = audio * (0.89 / peak)  # consistent level, about -1 dBFS peak
    sf.write(out, audio, sr)
    res = {"duration": len(audio) / sr}
    if align_words:
        res["words"] = align(out, text)
    return res


if __name__ == "__main__":
    req = json.load(sys.stdin)
    print(json.dumps(synth(req["text"], req["out"], req["voice"], req.get("speed", 1.0), req.get("align", True))))
