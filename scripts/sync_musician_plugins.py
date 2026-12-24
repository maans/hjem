#!/usr/bin/env python3
"""Synchronize the installed music plugins from a single Forge checkout."""

import argparse
from collections import Counter
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from apply_akustisk_scores import install_scores
from update_abc_plugin import atomic_write, replace_plugin, version

PLUGINS = ("abc", "repertoire", "musescore-import", "print-article", "music")
PREFIX = "$:/plugins/huwiki/"
TAB_MODULES = ("tabs.js", "score-reader.js", "instrument-view.js", "chord-grips.js", "grip-workshop.js", "i18n.js", "sheet-layout.js", "live-sample-mixer.js", "large-score-synth.js", "audio-sequence.js", "reserve-mixer.js")
TAB_PATCH = Path(__file__).with_name("akustisk-abc-tab.patch").resolve()
AKUSTISK = Path("akustisk/index.html")


def load_releases(forge: Path) -> dict:
    releases = {}
    for name in PLUGINS:
        path = forge / "plugins" / name / "dist" / "plugin.json"
        plugin = json.loads(path.read_bytes())
        if plugin.get("title") != PREFIX + name or plugin.get("plugin-type") != "plugin":
            raise ValueError(f"{path}: unexpected Forge plugin title or type")
        version(plugin.get("version"))
        bundled = json.loads(plugin["text"])["tiddlers"]
        if not isinstance(bundled, dict) or not bundled:
            raise ValueError(f"{path}: no bundled tiddlers")
        if name == "abc" and PREFIX + "abc/fullscreen.js" not in bundled:
            raise ValueError(f"{path}: the shared fullscreen controller is missing")
        releases[name] = plugin
    return releases


def fix_akustisk_tab_layout(text: str) -> str:
    """Adapt the two single-staff assumptions in the embedded ABCJS 6.7.2."""
    # An empty instrument produces a null slot. The first-line loop handles
    # null already, but the following-line loop tries to read its params.
    # An explicit guitar below a monophonic horn needs ALL guitar voices,
    # even when more than one staff is present.
    changes = [
        ('r[i].params.firstStaffOnly&&(r[i].params.suppress=!0)',
         'r[i]&&r[i].params.firstStaffOnly&&(r[i].params.suppress=!0)'),
        ('(g.staffs,T)&&(S=T.voices.length),d.voices=[]',
         '(g.staffs,T)&&(S=T.voices.length),e.params.huwAllVoices&&(S=T.voices.length),d.voices=[]'),
    ]
    for before, after in changes:
        if after in text:
            continue
        if text.count(before) != 1:
            raise ValueError('Check the multi-staff TAB adapter against the new ABCJS version')
        text = text.replace(before, after)
    return text


def overlay_akustisk_tab(abc: dict) -> dict:
    payload = json.loads(abc["text"])
    renderer = payload["tiddlers"][PREFIX + "abc/vendor/abcjs.js"]
    renderer["text"] = fix_akustisk_tab_layout(renderer["text"])
    with TemporaryDirectory() as work:
        root = Path(work)
        for name in TAB_MODULES:
            module = payload["tiddlers"].get(PREFIX + "abc/" + name)
            if not module:
                raise ValueError(f"Akustisk TAB patch requires the ABC module {name}")
            (root / name).write_bytes(module["text"].encode("utf-8"))

        command = ["git", "apply", "--whitespace=nowarn"]
        result = subprocess.run(
            [*command, "--check", str(TAB_PATCH)], cwd=root, capture_output=True, text=True
        )
        if result.returncode:
            already_applied = subprocess.run(
                [*command, "--reverse", "--check", str(TAB_PATCH)],
                cwd=root, capture_output=True, text=True,
            )
            if already_applied.returncode == 0:
                return abc
            raise ValueError(f"Akustisk TAB patch conflicts with Forge ABC {abc['version']}."
                             f" Update {TAB_PATCH.name} before publishing.\n{result.stderr.strip()}")

        subprocess.run([*command, str(TAB_PATCH)], cwd=root, check=True)
        for name in TAB_MODULES:
            payload["tiddlers"][PREFIX + "abc/" + name]["text"] = (
                (root / name).read_bytes().decode("utf-8")
            )
    return {**abc, "text": json.dumps(payload, ensure_ascii=False, separators=(",", ":"))}


def synchronize(forge: Path, wiki_root: Path) -> None:
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=forge, text=True).strip()
    print(f"Forge revision {revision}", flush=True)
    releases = load_releases(forge)
    files = sorted(wiki_root.rglob("index.html"))
    if not files:
        raise ValueError(f"{wiki_root}: no wiki files found")

    akustisk = wiki_root / AKUSTISK
    akustisk_releases = releases
    if akustisk in files:
        akustisk_releases = {**releases, "abc": overlay_akustisk_tab(releases["abc"])}
    counts = {name: Counter() for name in releases}
    planned = []
    for path in files:
        original = path.read_bytes()
        updated = original.decode("utf-8")
        plugins = akustisk_releases if path == akustisk else releases
        statuses = {}
        for name, plugin in plugins.items():
            try:
                updated, status = replace_plugin(updated, plugin, plugin["title"])
            except ValueError as exc:
                raise ValueError(f"{path} ({name}): {exc}") from exc
            statuses[name] = status
            counts[name][status] += 1
        if statuses["repertoire"] != "absent" and statuses["abc"] == "absent":
            raise ValueError(f"{path}: Repertoire requires the matching ABC plugin")
        if path == akustisk and statuses["abc"] == "absent":
            raise ValueError(f"{path}: ABC plugin missing")
        if path == akustisk:
            updated = install_scores(updated)
        if updated != original.decode("utf-8"):
            planned.append((path, updated.encode("utf-8")))

    for path, data in planned:
        atomic_write(path, data)
    for name, plugin in releases.items():
        count = counts[name]
        print(f"{name} {plugin['version']}: {count['updated']} updated, "
              f"{count['current']} current, {count['absent']} absent")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--forge", type=Path, required=True)
    parser.add_argument("--wiki-root", type=Path, default=Path("wiki"))
    args = parser.parse_args()
    try:
        synchronize(args.forge, args.wiki_root)
    except (OSError, KeyError, ValueError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f"{exc}\n")


if __name__ == "__main__":
    main()
