"""Voice notes to text, locally (free): faster-whisper small.en on the CPU, so it never waits for the GPU.
  python transcribe.py <16 kHz mono wav> [prompt]
The prompt lists names and topics the speaker is likely to say (creators, current topics), which helps
whisper spell jargon like "B-tree" or "Postgres". Prints {"text": "..."} on stdout."""
import json
import os
import sys

os.environ.setdefault("HF_HOME", os.path.join(os.path.dirname(os.path.abspath(__file__)), "models/hf"))

import soundfile as sf
from faster_whisper import WhisperModel

out, sys.stdout = sys.stdout, sys.stderr  # keep stdout for the result only
audio, sr = sf.read(sys.argv[1], dtype="float32")
if audio.ndim > 1:
    audio = audio.mean(axis=1)
prompt = sys.argv[2] if len(sys.argv) > 2 else None
model = WhisperModel("small.en", device="cpu", compute_type="int8", cpu_threads=8)
segs, _ = model.transcribe(audio, language="en", initial_prompt=prompt, vad_filter=True, beam_size=5)
text = " ".join(s.text.strip() for s in segs).strip()
print(json.dumps({"text": text}), file=out, flush=True)
