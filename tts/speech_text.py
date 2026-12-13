"""Shared helpers for local voices: turning script text into speakable sentences, and recovering
word timings from the generated audio (local engines don't report them; captions and cues need them)."""
import re

# Symbols and code that TTS engines read badly. Order matters: specific patterns first.
REPLACEMENTS = [
    (r"\bO\(\s*1\s*\)", "O of one"),
    (r"\bO\(\s*log\s*n\s*\)", "O of log n"),
    (r"\bO\(\s*n\s*log\s*n\s*\)", "O of n log n"),
    (r"\bO\(\s*n\s*(\^\s*2|²)\s*\)", "O of n squared"),
    (r"\bO\(\s*n\s*(\^\s*3|³)\s*\)", "O of n cubed"),
    (r"\bO\(\s*2\s*\^\s*n\s*\)", "O of two to the n"),
    (r"\bO\(\s*n\s*\)", "O of n"),
    (r"(\w+)\[(\w+)\]", r"\1 \2"),          # nums[left] -> nums left
    (r"(\w+)\(\)", r"\1"),                  # len() -> len
    (r"->|=>", " to "),
    (r"<=", " less than or equal to "),
    (r">=", " greater than or equal to "),
    (r"!=", " not equal to "),
    (r"==", " equals "),
    (r"(?<=\s)=(?=\s)", " equals "),
    (r"(?<=\s)\+(?=\s)", " plus "),
    (r"(\d)\s*%", r"\1 percent"),
    (r"\s&\s", " and "),
    (r"\be\.g\.", "for example"),
    (r"\bi\.e\.", "that is"),
    (r"\bvs\.?\b", "versus"),
    (r"\betc\.", "and so on"),
    (r"`", ""),
    (r"\*", ""),
    (r"\s+", " "),
]


def normalize(text: str) -> str:
    for pat, rep in REPLACEMENTS:
        text = re.sub(pat, rep, text)
    return text.strip()


def sentences(text: str) -> list[str]:
    """Split into sentences, keeping the end punctuation (it decides the pause and pace)."""
    parts = re.split(r"(?<=[.!?…])\s+|(?<=:)\s+(?=[A-Z])", text.strip())
    return [p.strip() for p in parts if p.strip()]


def prosody(s: str, base_speed: float) -> tuple[float, float]:
    """(speed, pause after in seconds) for one sentence.
    Questions are a touch slower with a longer pause (time to think); short punchy lines land slower;
    long explanatory sentences move a little quicker; a colon sets up a reveal."""
    words = len(s.split())
    speed, pause = base_speed, 0.32
    if s.endswith("?"):
        speed *= 0.95
        pause = 0.55
    elif s.endswith("!"):
        speed *= 1.04
        pause = 0.35
    elif s.endswith(":"):
        pause = 0.45
    if words <= 5:
        speed *= 0.95
        pause = max(pause, 0.4)
    elif words >= 22:
        speed *= 1.04
    return speed, pause


_whisper = None


def align(wav_path: str, text: str) -> list[dict]:
    """Word timings for `text` in the audio: transcribe with word timestamps, then map the
    script's words onto the recognised ones. Unmatched script words are interpolated."""
    global _whisper
    import difflib
    import soundfile as sf
    from faster_whisper import WhisperModel

    if _whisper is None:
        _whisper = WhisperModel("small.en", device="cpu", compute_type="int8", cpu_threads=8)
    audio, sr = sf.read(wav_path, dtype="float32")
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    if sr != 16000:
        import numpy as np
        idx = np.linspace(0, len(audio) - 1, int(len(audio) * 16000 / sr))
        audio = np.interp(idx, np.arange(len(audio)), audio).astype("float32")
    segs, _ = _whisper.transcribe(audio, language="en", word_timestamps=True)
    heard = [(w.word, float(w.start), float(w.end)) for s in segs for w in s.words]

    key = lambda w: re.sub(r"[^a-z0-9]", "", w.lower())
    script = text.split()
    a, b = [key(w) for w in script], [key(w[0]) for w in heard]
    times: list[tuple[float, float] | None] = [None] * len(script)
    for blk in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks():
        for k in range(blk.size):
            _, st, en = heard[blk.b + k]
            times[blk.a + k] = (st, en)
    # fill gaps by spreading them evenly between the known neighbours
    total = len(audio) / 16000
    i = 0
    while i < len(times):
        if times[i] is not None:
            i += 1
            continue
        j = i
        while j < len(times) and times[j] is None:
            j += 1
        lo = times[i - 1][1] if i > 0 else 0.0
        hi = times[j][0] if j < len(times) else total
        step = (hi - lo) / (j - i)
        for k in range(i, j):
            times[k] = (lo + step * (k - i), lo + step * (k - i + 1))
        i = j
    return [{"text": w, "start": round(t[0], 3), "end": round(t[1], 3)} for w, t in zip(script, times)]


def heard_ok(wav_path: str, text: str) -> tuple[bool, float, str]:
    """Did the audio say the text? Catches TTS that repeats, skips or rambles.
    Returns (ok, similarity 0-1, what was heard)."""
    global _whisper
    import difflib
    import soundfile as sf
    from faster_whisper import WhisperModel

    if _whisper is None:
        _whisper = WhisperModel("small.en", device="cpu", compute_type="int8", cpu_threads=8)
    audio, sr = sf.read(wav_path, dtype="float32")
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    if sr != 16000:
        import numpy as np
        idx = np.linspace(0, len(audio) - 1, int(len(audio) * 16000 / sr))
        audio = np.interp(idx, np.arange(len(audio)), audio).astype("float32")
    heard = " ".join(s.text.strip() for s in _whisper.transcribe(audio, language="en")[0])
    key = lambda t: [re.sub(r"[^a-z0-9]", "", w.lower()) for w in t.split() if re.sub(r"[^a-z0-9]", "", w.lower())]
    a, b = key(text), key(heard)
    sim = difflib.SequenceMatcher(None, a, b, autojunk=False).ratio()
    return sim >= 0.85 and len(b) <= len(a) + 3, round(sim, 3), heard
