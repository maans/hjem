#!/usr/bin/env python3
"""Create a ZIP containing the Olav HTML wiki and all its published audio files."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZIP_STORED

root = Path(__file__).resolve().parents[1]
folder = root / "wiki" / "olav"
html = folder / "index.html"
media = folder / "media"
archive = folder / "olavs-repertoire-med-lyd.zip"
audio_types = {".mp3", ".m4a", ".aac", ".ogg", ".oga", ".wav", ".flac"}
files = sorted(p for p in media.iterdir() if p.is_file() and p.suffix.lower() in audio_types)
if not html.is_file() or not files:
    raise SystemExit("Olav portable ZIP: missing HTML or audio files")
names = ["Olavs-repertoire.html"] + [p.name for p in files]
if len(names) != len(set(names)):
    raise SystemExit("Olav portable ZIP: duplicate filenames")
with ZipFile(archive, "w") as z:
    z.write(html, "Olavs-repertoire.html", compress_type=ZIP_DEFLATED, compresslevel=6)
    for audio in files:
        z.write(audio, audio.name, compress_type=ZIP_STORED)
with ZipFile(archive) as z:
    if z.namelist() != names or z.testzip() is not None:
        raise SystemExit("Olav portable ZIP: verification failed")
    for name, original in zip(names[1:], files):
        if z.getinfo(name).file_size != original.stat().st_size:
            raise SystemExit(f"Olav portable ZIP: size mismatch: {name}")
print(f"Packaged Olav wiki + {len(files)} audio files: {archive.stat().st_size} bytes")
