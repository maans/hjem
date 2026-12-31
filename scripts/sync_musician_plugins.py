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
TAB_MODULES = ("tabs.js", "score-reader.js", "instrument-view.js", "chord-grips.js", "grip-workshop.js", "i18n.js", "sheet-layout.js", "live-sample-mixer.js", "large-score-synth.js", "audio-sequence.js", "reserve-mixer.js", "minimal-player.js", "part-notation.js", "floating-mixer.js")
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
    """Adapt the single-staff assumptions in the embedded ABCJS 6.7.2."""
    # An empty instrument produces a null slot. The first-line loop handles
    # null already, but the following-line loop tries to read its params.
    # An explicit guitar below a monophonic horn needs ALL guitar voices,
    # even when more than one staff is present.
    changes = [
        ('r[i].params.firstStaffOnly&&(r[i].params.suppress=!0)',
         'r[i]&&r[i].params.firstStaffOnly&&(r[i].params.suppress=!0)'),
        ('(g.staffs,T)&&(S=T.voices.length),d.voices=[]',
         '(g.staffs,T)&&(S=T.voices.length),e.params.huwAllVoices&&(S=T.voices.length),d.voices=[]'),
        # Match the per-staff capo to the existing ABCJS score= intervals.
        ('var o={_B:2,_E:9,_b:-10,_e:-3}[s.token]',
         'var o={_B:2,_E:9,_b:-10,_e:-3,_d:-1,d:-2,e:-4,f:-5,_g:-6,g:-7,_a:-8}[s.token]'),
        # ABCJS has already moved past the guitar's full lower extent (bass
        # stems and dynamics included). Do not reserve it again above TAB.
        # Keep the normal three-step clearance and the original bar geometry.
        ('x=g.staffs[y],k=f+3-x.bottom-b;x.isTabStaff',
         'x=g.staffs[y],k=e.params.huwCompactTab?f+3:f+3-x.bottom-b;x.isTabStaff'),
        # All parts on a staff share its chord and annotation lanes. Keep
        # the highest lane count instead of letting the last (bass) voice
        # erase space reserved for the melody's chords and playing marks.
        ('e.staff.specialY.chordLines=function(e){var t,r,n,a=[0],i=[0];',
         'e.staff.specialY.chordLines=function(e,h){var t,r,n,a=[0],i=[0];'),
        ('{above:a.length,below:i.length}}(e.children),t=0;t<e.otherchildren.length',
         '{above:Math.max(a.length,h?h.above:0),below:i.length}}(e.children,e.staff.specialY.chordLines),t=0;t<e.otherchildren.length'),
        # Allow one staff space (two pitch steps) for beams and grace stems.
        ('i(c,l,"lyricHeightAbove"),i(c,l,"chordHeightAbove"',
         'i(c,l,"lyricHeightAbove"),c.specialY.chordHeightAbove&&(c.top+=2),i(c,l,"chordHeightAbove"'),
        # Place staccato on the outside of a separate lower voice.
        ('r>9&&d++;var m=n/2;"center"!==s.getSymbolAlign(p)',
         'r>9&&d++;"staccato"===t[f]&&"down"===l&&1===e.voicenumber&&2===e.voicetotal&&'
         '(d=a.bottom-1);var m=n/2;"center"!==s.getSymbolAlign(p)'),
        # ABCJS normally assigns half the main note to every grace group. A single
        # explicitly shortened acciaccatura {/f/8} may instead rearticulate the
        # preceding pitch immediately before the beat. Leave all other graces alone.
        ('function I(e,t){var r,n=D(O(e.time),t);',
         'function I(e,t){var r,huwLead=0,n=D(O(e.time),t);'),
        ('e.elem&&(e.elem.midiGraceNotePitches=function',
         'e.elem&&r.length===1&&e.gracenotes[0].acciaccatura&&e.gracenotes[0].duration===1/64&&'
         'e.pitches&&e.pitches.length===1&&(function(prev){'
         'if(!prev||prev.cmd!=="note"||prev.instrument!==h||prev.pitch!==r[0].pitch||'
         'prev.duration<=1/64||Math.abs(prev.start+prev.duration-O(e.time))>.000001)return;'
         'huwLead=r[0].duration=1/64;prev.duration-=huwLead})(u[u.length-1]),'
         'e.elem&&(e.elem.midiGraceNotePitches=function'),
        ('}(r,O(e.time),2*n/3,h))),e.elem)',
         '}(r,O(e.time)-huwLead,2*n/3,h))),e.elem)'),
        ('e.gracenotes&&(T.duration=T.duration/2,T.start=T.start+T.duration)',
         'e.gracenotes&&!huwLead&&(T.duration=T.duration/2,T.start=T.start+T.duration)'),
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
    # From 0.3.147 Forge has the duet scores, E-flat guitar and TAB changes itself.
    if "abc-score-views" in payload["tiddlers"][PREFIX + "abc/score-reader.js"]["text"]:
        return abc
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
    # Identify the actual renderer used by all installed ABC readers, including
    # local TAB overlays, when checking a spacing release.
    renderer = json.loads(releases["abc"]["text"])["tiddlers"][PREFIX + "abc/vendor/abcjs.js"]["text"]
    if releases["abc"]["version"] == "0.3.140" and "huChords(g,true)" not in renderer:
        raise ValueError("ABC 0.3.140 is missing the chord spacing fix")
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
        if statuses["abc"] != "absent":
            print(f"{path}: ABC {plugins['abc']['version']} {statuses['abc']}")
        if statuses["repertoire"] != "absent" and statuses["abc"] == "absent":
            raise ValueError(f"{path}: Repertoire requires the matching ABC plugin")
        if path == akustisk and statuses["abc"] == "absent":
            raise ValueError(f"{path}: ABC plugin missing")
        if path == akustisk:
            # Validate theme rhythms, walking bass, turnarounds and ties with the ABC renderer shipped in this build.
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
