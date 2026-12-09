#!/usr/bin/env python3
"""Read-only local audit for TiddlyDock / VisTWSite; no API calls or writes."""
from __future__ import annotations
from pathlib import Path
import json, re, sys

root = Path(sys.argv[1]).expanduser() if len(sys.argv) > 1 else Path.home() / "HUWiki" / "VisTWSite"
if not root.is_dir():
    raise SystemExit(f"Folder not found: {root}\nUsage: python3 oauth-scope-audit.py ~/HUWiki/VisTWSite")

manifest_path = root / "appsscript.json"
print(f"Reading local Apps Script project: {root}")
try:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
except (OSError, ValueError) as err:
    raise SystemExit(f"Cannot read manifest {manifest_path}: {err}")

scopes = manifest.get("oauthScopes")
if not isinstance(scopes, list):
    print("\n⚠ No explicit oauthScopes array in appsscript.json.")
    print("Apps Script may auto-detect permissions; inspect Overview > Project OAuth Scopes.")
    scopes = []
else:
    print("\nManifest oauthScopes:")
    for scope in scopes:
        if not isinstance(scope, str):
            print("  ⚠ Invalid non-string scope entry")
            continue
        if scope in {
            "https://www.googleapis.com/auth/drive",
            "https://www.googleapis.com/auth/drive.readonly",
            "https://www.googleapis.com/auth/drive.metadata",
            "https://www.googleapis.com/auth/drive.metadata.readonly",
        }:
            flag = "⚠ RESTRICTED"
        elif scope == "https://www.googleapis.com/auth/drive.file":
            flag = "✓ limited per-file access"
        elif scope == "https://www.googleapis.com/auth/drive.install":
            flag = "i Drive UI install integration only"
        else:
            flag = "verify classification/use"
        print(f"  {flag} — {scope}")

checks = {
    "DriveApp (may require broad Drive scope)": r"\bDriveApp\b",
    "Google Drive advanced service": r"\bDrive\.(?:Files|Permissions|Changes|About)\b",
    "Google Picker": r"(?:google\.picker|PickerBuilder|DocsView|setOAuthToken)",
    "OAuth access token": r"(?:getOAuthToken|access_token|oauth_token)",
    "External HTTP calls": r"\bUrlFetchApp\b|fetch\s*\(\s*['\"]https?://",
    "Browser storage": r"\b(?:localStorage|sessionStorage|indexedDB)\b",
    "Apps Script storage": r"\b(?:CacheService|PropertiesService)\b",
    "Logging": r"\b(?:Logger\.log|console\.(?:log|info|error))\s*\(",
}
hits: dict[str, list[str]] = {k: [] for k in checks}
files = 0
for path in sorted(root.rglob("*")):
    if path.suffix.lower() not in {".js", ".gs", ".html"} or any(part in {"node_modules", ".git", "build"} for part in path.parts):
        continue
    files += 1
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except (OSError, UnicodeError):
        continue
    for line_no, line in enumerate(lines, start=1):
        for label, pattern in checks.items():
            if re.search(pattern, line, flags=re.IGNORECASE):
                hits[label].append(f"{path.relative_to(root)}:{line_no}")

print(f"\nScanned {files} text source files; printing locations only (not code or secrets).")
for label, refs in hits.items():
    print(f"\n{label}: {len(refs)} occurrence(s)")
    for ref in refs[:15]:
        print("  ", ref)
    if len(refs) > 15:
        print(f"  ... {len(refs)-15} more")

print("\nNext checks (manual, not implied by scanner results):")
print("  1. Apps Script > Overview > Project OAuth Scopes; compare to the manifest.")
print("  2. Google Auth Platform > Data Access; remove scopes no longer needed.")
print("  3. Confirm deployed /exec version and 'execute as user accessing app'.")
print("  4. Check whether logs, storage and third-party scripts match the privacy policy.")
print("  5. Test Picker, read/write access, failed save and school/private accounts.")
