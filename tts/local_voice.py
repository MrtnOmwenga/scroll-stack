"""Local narration for reviews: Orpheus (llama.cpp on the GPU) or Chatterbox Turbo (clones a reference clip).
Every chunk is checked against the script with whisper and regenerated if it repeated, skipped or rambled.
The result is sped up (pitch kept), saved as mp3, and word-aligned for captions.

Run in .venv-chatter, with HSA_OVERRIDE_GFX_VERSION=10.3.0. Input on stdin:
  {"jobs": [{"text": "...", "out": "/abs/path.mp3", "tts": {"provider": "orpheus", "voice": "leah", "speed": 1.2}}]}
  tts can also be {"provider": "chatterbox", "ref": "tts/voices/bram.flac", "speed": 1.2} (ref relative to the repo).
Prints one JSON line per job: {"out", "duration", "words", "seconds", "retries"} or {"out", "error"}.
Starts the Orpheus server if a job needs it and nothing is listening, and stops it again at the end.
With --serve it reads one job per line instead and keeps running until stdin closes (see serve())."""
import json
import os
import subprocess
import sys
import tempfile
import time

os.environ.setdefault("HF_HOME", os.path.join(os.path.dirname(os.path.abspath(__file__)), "models/hf"))

import numpy as np
import requests
import soundfile as sf

from speech_text import align, heard_ok, normalize

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
GAP = 0.12  # seconds of silence between chunks (before the speed-up)
TRIES = 3


def ensure_orpheus():
    """Returns the server process if we started it (so we stop it), else None."""
    try:
        if requests.get("http://127.0.0.1:8790/health", timeout=2).ok:
            return None
    except requests.RequestException:
        pass
    llama = next(os.path.join(HERE, "models/llama", d, "llama-server") for d in sorted(os.listdir(os.path.join(HERE, "models/llama"))))
    p = subprocess.Popen([llama, "-m", os.path.join(HERE, "models/orpheus/orpheus-q8.gguf"), "-ngl", "99", "-c", "8192",
                          "--port", "8790", "--host", "127.0.0.1"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(120):
        try:
            if requests.get("http://127.0.0.1:8790/health", timeout=2).ok:
                return p
        except requests.RequestException:
            pass
        time.sleep(1)
    p.kill()
    raise RuntimeError("Orpheus server didn't start")


_cb = None


def chatterbox():
    global _cb
    if _cb is None:
        from chatterbox.tts_turbo import ChatterboxTurboTTS
        _cb = ChatterboxTurboTTS.from_pretrained(device="cuda")
    return _cb


def gen_chunk(text: str, tts: dict, first: bool) -> tuple[np.ndarray, int]:
    if tts["provider"] == "orpheus":
        from orpheus_tts import SR, decode, tokens
        return decode(tokens(text, tts["voice"])), SR
    m = chatterbox()
    # load the reference once per job (re-reading it per chunk makes MIOpen re-tune and crawl on this AMD card)
    w = m.generate(text, audio_prompt_path=os.path.join(ROOT, tts["ref"]) if first else None)
    return w.squeeze().cpu().numpy(), m.sr


def synth(job: dict) -> dict:
    from orpheus_tts import chunks
    t0 = time.time()
    tts = job["tts"]
    parts, sr, retries = [], 24000, 0
    with tempfile.TemporaryDirectory() as tmp:
        for i, c in enumerate(chunks(job["text"])):
            best = None
            for attempt in range(TRIES):
                a, sr = gen_chunk(c, tts, i == 0 and attempt == 0)
                f = os.path.join(tmp, f"c{i}.wav")
                sf.write(f, a, sr)
                ok, sim, _ = heard_ok(f, c)
                if best is None or sim > best[1]:
                    best = (a, sim)
                if ok:
                    break
                retries += 1
            parts += [best[0], np.zeros(int(sr * GAP))]
        a = np.concatenate(parts)
        a = a * (0.89 / (float(np.abs(a).max()) or 1.0))
        raw = os.path.join(tmp, "raw.wav")
        sf.write(raw, a, sr)
        fast = os.path.join(tmp, "fast.wav")
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", raw, "-af", f"atempo={tts.get('speed', 1.0)}", fast], check=True)
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", fast, "-b:a", "128k", job["out"]], check=True)
        words = align(fast, normalize(job["text"]))
        dur = sf.info(fast).duration
    return {"out": job["out"], "duration": round(dur, 2), "words": words, "seconds": round(time.time() - t0, 1), "retries": retries}


def serve(out):
    """--serve: one job per stdin line, one result line each, until stdin closes. The model stays loaded between
    jobs (the server keeps this process alive while there's work), and only one model is on the GPU at a time."""
    global _cb
    orpheus = None  # the Orpheus server, if this process started it
    for line in sys.stdin:
        if not line.strip():
            continue
        j = json.loads(line)
        try:
            if j["tts"]["provider"] == "orpheus":
                if _cb is not None:  # free Chatterbox before Orpheus loads
                    import torch
                    _cb = None
                    torch.cuda.empty_cache()
                if orpheus is None:
                    orpheus = ensure_orpheus()
            elif orpheus is not None:  # and the other way round
                orpheus.terminate()
                orpheus.wait()
                orpheus = None
            print(json.dumps(synth(j)), file=out, flush=True)
        except Exception as e:
            print(json.dumps({"out": j.get("out"), "error": str(e)}), file=out, flush=True)
    if orpheus is not None:
        orpheus.terminate()
        orpheus.wait()


if __name__ == "__main__":
    out, sys.stdout = sys.stdout, sys.stderr  # libraries print progress; keep stdout for results only
    if "--serve" in sys.argv:
        serve(out)
        sys.exit(0)
    jobs = json.load(sys.stdin)["jobs"]
    # Orpheus jobs first, then free its ~4 GB before Chatterbox loads: both at once overflow the 8 GB card
    # and Orpheus slows ~10x when llama.cpp spills into system memory.
    orph = [j for j in jobs if j["tts"]["provider"] == "orpheus"]
    rest = [j for j in jobs if j["tts"]["provider"] != "orpheus"]

    def run(batch):
        for j in batch:
            try:
                print(json.dumps(synth(j)), file=out, flush=True)
            except Exception as e:  # one bad job shouldn't sink the batch
                print(json.dumps({"out": j["out"], "error": str(e)}), file=out, flush=True)

    server = ensure_orpheus() if orph else None
    try:
        run(orph)
    finally:
        if server:
            server.terminate()
            server.wait()
    run(rest)
