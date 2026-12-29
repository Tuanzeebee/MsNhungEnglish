"""Word timestamps for a test's audio with faster-whisper. Docker-only (heavy import)."""

import io

from faster_whisper import WhisperModel

from worker.markers import Word

_model = None


def transcribe_words(mp3, heartbeat=lambda: None):
    """mp3 bytes -> [Word]; heartbeat() is called after each segment (a test's audio takes minutes)."""
    global _model
    if _model is None:  # the image ships base.en (see ocr-worker.Dockerfile)
        _model = WhisperModel("base.en", device="cpu", compute_type="int8")
    segments, _ = _model.transcribe(io.BytesIO(mp3), language="en", word_timestamps=True)
    out = []
    for seg in segments:
        out += [Word(text=w.word.strip(), start_ms=int(w.start * 1000), end_ms=int(w.end * 1000)) for w in seg.words or []]
        heartbeat()
    return out
