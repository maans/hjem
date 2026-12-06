#!/usr/bin/env python3
"""Produce a timestamped *draft* of lyrics sung in the user's own Olav recording.

This file deliberately does not publish an unreviewed ASR result as final lyrics.
The transcription is derived from wiki/olav/media/ring-them-bells.mp3, not from
internet lyrics, song-title lookup or music streaming metadata.
"""
from pathlib import Path
import datetime
import hashlib
import json
import os

from faster_whisper import WhisperModel

root=Path(__file__).resolve().parents[1]
src=root/"wiki/olav/media/ring-them-bells.mp3"
target=root/"wiki/olav/source"
assert src.exists(), f"missing {src}"
model_id=os.getenv("OLAV_WHISPER_MODEL","small.en")
model=WhisperModel(model_id, device="cpu", compute_type="int8", cpu_threads=int(os.getenv("WHISPER_THREADS","4")), num_workers=1)
segments, info=model.transcribe(
    str(src),
    language="en",
    task="transcribe",
    beam_size=5,
    best_of=5,
    temperature=[0.0,0.2,0.4],
    condition_on_previous_text=False,
    no_speech_threshold=0.65,
    log_prob_threshold=-1.0,
    compression_ratio_threshold=2.4,
    initial_prompt="These are sung English-language lyrics in a musical recording. Transcribe the words you can hear. Do not invent words in instrumental passages.",
    word_timestamps=False,
    vad_filter=False,
)
data=[]
for s in segments:
    line={
        "start":round(float(s.start),2),
        "end":round(float(s.end),2),
        "text":s.text.strip(),
        "average_log_probability":round(float(s.avg_logprob),3),
        "no_speech_probability":round(float(s.no_speech_prob),3)
    }
    if line["text"]: data.append(line)
    print(f'{line["start"]:6.1f}–{line["end"]:6.1f}: {line["text"]}',flush=True)

record={
    "source":"Original recording supplied by the user; not web lyrics",
    "source_file":"wiki/olav/media/ring-them-bells.mp3",
    "audio_sha256":hashlib.sha256(src.read_bytes()).hexdigest(),
    "model":model_id,
    "language":info.language,
    "language_probability":round(float(info.language_probability),3),
    "duration":round(float(info.duration),2),
    "review_status":"draft - singing ASR, not manually verified",
    "segments":data
}
target.mkdir(parents=True,exist_ok=True)
(target/"ring-them-bells-lyrics-draft.json").write_text(json.dumps(record,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
def stamp(t):
    m,s=divmod(round(t),60)
    return f"{m:02d}:{s:02d}"
lines=["# Ring Them Bells — sangtekst, automatisk transskriptionsudkast",
       "",
       "Kilde: Olavs vedhæftede MP3, ikke tekst hentet på nettet.",
       "**Foreløbigt udkast:** Automatisk genkendelse kan misforstå sang, synge med instrumenter eller springe linjer over.",
       "Kontrollér alle linjer mod originalen, før de lægges ind under melodinoder i et ABC-leadsheet.",
       "",
      ]
for s in data:
    flag=" ⚠" if s["average_log_probability"] < -0.75 or s["no_speech_probability"] > 0.55 else ""
    lines.append(f'- **{stamp(s["start"])}–{stamp(s["end"])}** {s["text"]}{flag}')
(target/"ring-them-bells-lyrics-draft.md").write_text("\n".join(lines)+"\n",encoding="utf-8")
print("Draft transcription written",len(data),"segments",flush=True)
