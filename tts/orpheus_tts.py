"""Orpheus 3B (quantised GGUF) through llama.cpp's server on the GPU (Vulkan), decoded with SNAC.
Start the server first:
  models/llama/<build>/llama-server -m models/orpheus/orpheus-q8.gguf -ngl 99 -c 8192 --port 8790
Orpheus writes audio as <custom_token_N> text tokens, 7 per frame, which SNAC turns into 24 kHz audio.
Built-in voices: tara, leah, jess, leo, dan, mia, zac, zoe. Inline tags: <laugh> <chuckle> <sigh> <gasp> <groan>."""
import json
import re
import sys
import time

import numpy as np
import requests
import soundfile as sf
import torch
from snac import SNAC

from speech_text import normalize, sentences

URL = "http://127.0.0.1:8790/completion"
SR = 24000
_snac = None


def tokens(text: str, voice: str) -> list[int]:
    r = requests.post(URL, json={
        "prompt": f"<|audio|>{voice}: {text}<|eot_id|>",
        "n_predict": 2400, "temperature": 0.6, "top_p": 0.9, "repeat_penalty": 1.1,
        "cache_prompt": False,
    }, timeout=600)
    r.raise_for_status()
    nums = [int(n) for n in re.findall(r"<custom_token_(\d+)>", r.json()["content"])]
    codes = [n - 10 for n in nums if n >= 10]  # below 10 are control tokens (start/end of speech)
    return [c - (i % 7) * 4096 for i, c in enumerate(codes)]


def decode(ids: list[int]) -> np.ndarray:
    global _snac
    if _snac is None:
        _snac = SNAC.from_pretrained("hubertsiuzdak/snac_24khz").eval()
    n = len(ids) // 7
    f = np.array(ids[: n * 7]).reshape(n, 7)
    if (f < 0).any() or (f >= 4096).any():
        f = np.clip(f, 0, 4095)
    c0 = torch.tensor(f[:, 0]).unsqueeze(0)
    c1 = torch.tensor(f[:, [1, 4]].reshape(-1)).unsqueeze(0)
    c2 = torch.tensor(f[:, [2, 3, 5, 6]].reshape(-1)).unsqueeze(0)
    with torch.inference_mode():
        return _snac.decode([c0, c1, c2]).squeeze().numpy()


def chunks(text: str, max_words: int = 22) -> list[str]:
    """Orpheus drifts on long inputs, so send a sentence or two at a time."""
    out, cur = [], ""
    for s in sentences(normalize(text)):
        if cur and len((cur + " " + s).split()) > max_words:
            out.append(cur)
            cur = s
        else:
            cur = (cur + " " + s).strip()
    return out + ([cur] if cur else [])


def synth(text: str, out: str, voice: str) -> dict:
    t0 = time.time()
    parts = []
    for c in chunks(text):
        limit = len(c.split()) * 0.55 + 1.5  # seconds; longer means it repeated or rambled
        for _ in range(3):
            a = decode(tokens(c, voice))
            if len(a) / SR <= limit:
                break
        parts += [a, np.zeros(int(SR * 0.25))]
    a = np.concatenate(parts)
    a = a * (0.89 / (float(np.abs(a).max()) or 1.0))
    sf.write(out, a, SR)
    return {"seconds": round(time.time() - t0, 1), "duration": round(len(a) / SR, 1)}


if __name__ == "__main__":
    req = json.load(sys.stdin)
    print(json.dumps(synth(req["text"], req["out"], req["voice"])))
