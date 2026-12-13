"""Qwen3-TTS on the local GPU (AMD, via ROCm). Two steps per creator:
  design: the VoiceDesign model creates a voice from a text description and saves a short reference clip
  speak:  the Base model clones that reference for every line, so the voice stays the same across videos
Run with HSA_OVERRIDE_GFX_VERSION=10.3.0 (the RX 6600 isn't on ROCm's official list)."""
import gc
import json
import os
import sys
import time

# before huggingface_hub is imported, or it caches the default path
os.environ.setdefault("HF_HOME", os.path.join(os.path.dirname(os.path.abspath(__file__)), "models/hf"))

import numpy as np
import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

from speech_text import normalize

HERE = os.path.dirname(os.path.abspath(__file__))
VOICES = os.path.join(HERE, "models/voices")


def load(name: str) -> Qwen3TTSModel:
    return Qwen3TTSModel.from_pretrained(name, device_map="cuda:0", dtype=torch.float16, attn_implementation="sdpa")


def free(m):
    del m
    gc.collect()
    torch.cuda.empty_cache()


def design(voice_id: str, description: str, ref_text: str):
    """Create a creator's voice from a description; keeps the reference clip + its text."""
    os.makedirs(VOICES, exist_ok=True)
    m = load("Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign")
    wavs, sr = m.generate_voice_design(text=ref_text, language="English", instruct=description)
    sf.write(os.path.join(VOICES, f"{voice_id}.wav"), wavs[0], sr)
    json.dump({"text": ref_text, "description": description}, open(os.path.join(VOICES, f"{voice_id}.json"), "w"))
    free(m)


_base = None


def speak(voice_id: str, lines: list[str], outs: list[str]) -> list[float]:
    """Narrate lines in a designed voice; returns each clip's duration in seconds."""
    global _base
    if _base is None:
        _base = load("Qwen/Qwen3-TTS-12Hz-1.7B-Base")
    ref = json.load(open(os.path.join(VOICES, f"{voice_id}.json")))
    prompt = _base.create_voice_clone_prompt(ref_audio=os.path.join(VOICES, f"{voice_id}.wav"), ref_text=ref["text"])
    durs = []
    for text, out in zip(lines, outs):
        wavs, sr = _base.generate_voice_clone(text=normalize(text), language="English", voice_clone_prompt=prompt)
        a = wavs[0]
        a = a * (0.89 / (float(np.abs(a).max()) or 1.0))
        sf.write(out, a, sr)
        durs.append(len(a) / sr)
    return durs


if __name__ == "__main__":
    req = json.load(sys.stdin)
    t0 = time.time()
    if req["cmd"] == "design":
        design(req["voice"], req["description"], req["ref_text"])
        print(json.dumps({"ok": True, "seconds": round(time.time() - t0, 1)}))
    else:
        durs = speak(req["voice"], req["lines"], req["outs"])
        print(json.dumps({"durations": durs, "seconds": round(time.time() - t0, 1)}))
