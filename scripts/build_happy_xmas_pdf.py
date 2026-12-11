#!/usr/bin/env python3
"""Build the two-page Happy Xmas C-major chord-chart PDF and embedded assets.

This consumes only the already-public canonical happy-xmas-c.abc. It does not
transcribe or invent a melody and must not be used for arbitrary ABC syntax.
Unknown tokens, changed meter, missing bars, or changed repeat markers fail.

Dependencies: reportlab, PyMuPDF, and DejaVu Sans regular/bold TTF files.
Example (the output directory is optional; the JSON is always generated):
  python scripts/build_happy_xmas_pdf.py --output-dir /tmp/happy-xmas-c-pdf
Use --check to reproduce the assets and compare them with the committed JSON.
ReportLab invariant mode makes the PDF reproducible for fixed dependency/font
versions. JPEG bytes likewise depend on the PyMuPDF version used to render them.
"""
from __future__ import annotations

import argparse
import base64
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import tempfile
from xml.sax.saxutils import escape

import fitz
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "wiki/musik/source/happy-xmas-c.abc"
ASSETS = ROOT / "wiki/musik/source/happy-xmas-pdf.json"
TITLE = "Happy Xmas (War Is Over)"
PDF_TITLE = "$:/musik/assets/happy-xmas-c.pdf"
WIDTH, HEIGHT = A4
MARGIN = 32
ROW_WIDTH = WIDTH - 2 * MARGIN
CELL_WIDTH = ROW_WIDTH / 4
GRID_HEIGHT = 30
INK = HexColor("#173930")
GREEN = HexColor("#28614f")
GRAY = HexColor("#68756f")
EDGE = HexColor("#aebeb6")
PALE = HexColor("#f5f8f6")
FONT, BOLD = "HappySans", "HappySansBold"
TOKEN = re.compile(r'\s+|"(?:[^"\\]|\\.)*"|z\d+|\|:|:\||\|\||\|\]|\|')


def fail(message: str) -> None:
    raise ValueError(message)


def parse_source(source: str) -> tuple[dict, list[dict]]:
    """Strictly read the known 80-bar chart; never drop unfamiliar ABC tokens."""
    headers: dict[str, list[str]] = {}
    sections: list[dict] = []
    current: dict | None = None
    pending: dict | None = None
    next_repeat = False
    number = 0
    for lineno, line in enumerate(source.splitlines(), 1):
        if not line.strip():
            continue
        if line == "%%barsperstaff 4":
            headers.setdefault("barsperstaff", []).append("4")
            continue
        if line.startswith("P:"):
            if pending:
                fail(f"Unterminated bar before section on line {lineno}")
            current = {"title": line[2:].strip(), "bars": []}
            sections.append(current)
            continue
        if current is None:
            match = re.fullmatch(r"([A-Z]):(.*)", line)
            if not match:
                fail(f"Unsupported header on line {lineno}: {line}")
            headers.setdefault(match[1], []).append(match[2].strip())
            continue
        position = 0
        for token in TOKEN.finditer(line):
            if token.start() != position:
                fail(f"Unsupported ABC on line {lineno}: {line[position:token.start()]!r}")
            position = token.end()
            value = token.group()
            if value.isspace():
                continue
            if value.startswith('"'):
                if pending is None:
                    pending = {"annotations": [], "chords": [], "duration": 0, "repeat_start": next_repeat}
                    next_repeat = False
                decoded = json.loads(value)
                if decoded.startswith(("<", "^")):
                    pending["annotations"].append(decoded[1:])
                elif re.fullmatch(r"[A-G](?:#|b)?(?:m|maj|dim|aug|sus)?\d*(?:/[A-G](?:#|b)?)?", decoded):
                    pending["chords"].append(decoded)
                else:
                    fail(f"Unsupported annotation/chord on line {lineno}: {decoded!r}")
            elif value.startswith("z"):
                if pending is None:
                    fail(f"Rest without a chart entry on line {lineno}")
                pending["duration"] += int(value[1:])
                pending["rest_count"] = pending.get("rest_count", 0) + 1
            else:
                if pending:
                    if pending["duration"] != 6 or pending.get("rest_count") != 1 or len(pending["chords"]) != 1:
                        fail(f"Expected exactly one chord and z6 in bar {number + 1}")
                    number += 1
                    pending.update(number=number, chord=pending["chords"][0], repeat_end=value == ":|")
                    current["bars"].append(pending)
                    pending = None
                elif value != "|:":
                    fail(f"Unexpected empty bar marker on line {lineno}: {value!r}")
                if value == "|:":
                    next_repeat = True
        if position != len(line):
            fail(f"Unsupported ABC on line {lineno}: {line[position:]!r}")
        if pending:
            fail(f"Every written chart row must end at a barline (line {lineno})")
    expected = {"T": [TITLE], "M": ["6/8"], "L": ["1/8"], "K": ["C"], "barsperstaff": ["4"]}
    for key, value in expected.items():
        if headers.get(key) != value:
            fail(f"Unexpected {key}: {headers.get(key)!r}; expected {value!r}")
    tempo = re.fullmatch(r"3/8=(\d+)", "".join(headers.get("Q", [])))
    if not tempo or not 20 <= int(tempo[1]) <= 400:
        fail("Expected a dotted-quarter tempo between 20 and 400")
    headers["bpm"] = int(tempo[1])
    if [len(section["bars"]) for section in sections] != [16, 8, 16, 8, 16, 8, 8]:
        fail("Expected the complete three verses/choruses and eight-bar ending (80 written bars)")
    if [section["title"] for section in sections[:6]] != ["Vers 1", "Omkvæd 1", "Vers 2", "Omkvæd 2", "Vers 3", "Omkvæd 3"]:
        fail("Unexpected verse/chorus order")
    if not sections[6]["title"].startswith("Slutning") or number != 80 or next_repeat:
        fail("Missing or incomplete ending")
    bars = [bar for section in sections for bar in section["bars"]]
    if [bar["number"] for bar in bars if bar["repeat_start"]] != [73] or [bar["number"] for bar in bars if bar["repeat_end"]] != [80]:
        fail("The ending must keep its opening and closing repeat marks at bars 73 and 80")
    return headers, sections


def fonts(font_dir: Path | None) -> None:
    candidates = [font_dir] if font_dir else [Path("/usr/share/fonts/truetype/dejavu"), Path("/usr/share/fonts/dejavu")]
    chosen = next((p for p in candidates if p and (p / "DejaVuSans.ttf").is_file() and (p / "DejaVuSans-Bold.ttf").is_file()), None)
    if chosen is None:
        fail("DejaVu Sans TTFs not found; supply --font-dir with regular and bold files")
    pdfmetrics.registerFont(TTFont(FONT, str(chosen / "DejaVuSans.ttf")))
    pdfmetrics.registerFont(TTFont(BOLD, str(chosen / "DejaVuSans-Bold.ttf")))


def visible(text: str) -> str:
    return text.replace("–", "-").replace("—", "-")


def header(pdf: canvas.Canvas, page: int, bpm: int) -> float:
    pdf.setFillColor(INK)
    pdf.setFont(BOLD, 17)
    pdf.drawString(MARGIN, HEIGHT - 34, TITLE)
    pdf.setFont(BOLD, 10.5)
    pdf.setFillColor(GREEN)
    pdf.drawRightString(WIDTH - MARGIN, HEIGHT - 34, "AKKORDSKEMA · C")
    pdf.setFont(FONT, 9)
    pdf.drawString(MARGIN, HEIGHT - 51, f"6/8 · To hovedslag pr. takt · {bpm} slag/min · Fire takter pr. række")
    pdf.setFillColor(GRAY)
    pdf.setFont(FONT, 8.3)
    pdf.drawString(MARGIN, HEIGHT - 65, "John Lennon & Yoko Ono · Efter Arosia-korarket, sats Bente Laursen · D til C")
    pdf.drawString(MARGIN, HEIGHT - 78, "Optakt før første C. Break i sidste G i hvert omkvæd. Akkordskema uden melodistemme.")
    pdf.setStrokeColor(EDGE)
    pdf.setLineWidth(0.55)
    pdf.line(MARGIN, HEIGHT - 86, WIDTH - MARGIN, HEIGHT - 86)
    pdf.setFont(FONT, 7.5)
    pdf.drawString(MARGIN, 20, "80 skrevne takter · Slutningen gentages efter behov")
    pdf.drawRightString(WIDTH - MARGIN, 20, f"{page} / 2")
    return HEIGHT - 99


def draw_row(pdf: canvas.Canvas, bars: list[dict], y: float, lyric_style: ParagraphStyle) -> float:
    anchors = [index for index, bar in enumerate(bars) if bar["annotations"]]
    phrases = []
    lyric_height = 0.0
    for position, index in enumerate(anchors):
        end = anchors[position + 1] if position + 1 < len(anchors) else 4
        width = (end - index) * CELL_WIDTH - 12
        phrase = " ".join(bars[index]["annotations"])
        paragraph = Paragraph(escape(phrase), lyric_style)
        _, height = paragraph.wrap(width, 1000)
        if height > lyric_style.leading * 2 + 0.1:
            fail(f"Phrase needs more than two lines in bar {bars[index]['number']}; adjust layout explicitly")
        phrases.append((index, paragraph, width, height))
        lyric_height = max(lyric_height, height)
    for index, paragraph, width, height in phrases:
        paragraph.drawOn(pdf, MARGIN + index * CELL_WIDTH + 6, y - height)
    grid_top = y - lyric_height - 5
    bottom = grid_top - GRID_HEIGHT
    if bottom < 39:
        fail("Page content would overlap the footer")
    for index, bar in enumerate(bars):
        left = MARGIN + index * CELL_WIDTH
        pdf.setFillColor(PALE)
        pdf.setStrokeColor(EDGE)
        pdf.setLineWidth(0.55)
        pdf.rect(left, bottom, CELL_WIDTH, GRID_HEIGHT, stroke=1, fill=1)
        pdf.setFillColor(GRAY)
        pdf.setFont(FONT, 6.7)
        pdf.drawString(left + 5, grid_top - 9, str(bar["number"]))
        pdf.setFillColor(INK)
        pdf.setFont(BOLD, 15)
        pdf.drawCentredString(left + CELL_WIDTH / 2, bottom + 12, bar["chord"])
        # Two unpitched slashes indicate the two main beats of 6/8.
        pdf.setStrokeColor(GRAY)
        pdf.setLineWidth(0.7)
        for fraction in (0.32, 0.68):
            x = left + CELL_WIDTH * fraction
            pdf.line(x - 2, bottom + 3, x + 2, bottom + 9)
        pdf.setFillColor(INK)
        pdf.setStrokeColor(INK)
        if bar["repeat_start"] or bar["repeat_end"]:
            start = bar["repeat_start"]
            edge = left if start else left + CELL_WIDTH
            sign = 1 if start else -1
            pdf.setLineWidth(2)
            pdf.line(edge, bottom, edge, grid_top)
            pdf.setLineWidth(0.6)
            pdf.line(edge + sign * 4, bottom, edge + sign * 4, grid_top)
            for offset in (-4, 4):
                pdf.circle(edge + sign * 9, bottom + GRID_HEIGHT / 2 + offset, 1.25, stroke=0, fill=1)
    return bottom - 8


def build_pdf(destination: Path, headers: dict, sections: list[dict]) -> None:
    pdf = canvas.Canvas(str(destination), pagesize=A4, pageCompression=1, invariant=1)
    pdf.setTitle(TITLE + " - Akkordskema i C")
    pdf.setAuthor("John Lennon & Yoko Ono; akkordskema efter Bente Laursens korsats")
    pdf.setSubject("Transponeret akkordskema i C, 6/8, uden transskriberet melodi")
    style = ParagraphStyle("lyrics", fontName=FONT, fontSize=11.2, leading=14, textColor=INK, spaceAfter=0, spaceBefore=0)
    # Break after written bar 40: no verse or chorus is split across pages.
    for page, page_sections in enumerate((sections[:3], sections[3:]), 1):
        y = header(pdf, page, headers["bpm"])
        for section in page_sections:
            pdf.setFillColor(GREEN)
            pdf.setFont(BOLD, 10.5)
            pdf.drawString(MARGIN, y - 10.5, visible(section["title"]))
            y -= 21
            for index in range(0, len(section["bars"]), 4):
                y = draw_row(pdf, section["bars"][index:index + 4], y, style)
            y -= 2
        pdf.showPage()
    pdf.save()


def validate_pdf(pdf_path: Path, sections: list[dict]) -> fitz.Document:
    document = fitz.open(pdf_path)
    if len(document) != 2:
        fail("Expected exactly two PDF pages")
    expected_chords = Counter(bar["chord"] for section in sections for bar in section["bars"])
    actual_chords = Counter()
    numbers = []
    for page_index, page in enumerate(document):
        if abs(page.rect.width - WIDTH) > 0.1 or abs(page.rect.height - HEIGHT) > 0.1:
            fail("Expected A4 portrait pages")
        lines = [line.strip() for line in page.get_text().splitlines()]
        actual_chords.update(line for line in lines if line in expected_chords)
        numbers.extend(int(line) for line in lines if re.fullmatch(r"\d{1,2}", line))
        body = " ".join(page.get_text().split())
        page_sections = sections[:3] if page_index == 0 else sections[3:]
        for section in page_sections:
            if visible(section["title"]) not in body:
                fail("Missing section label in PDF")
            for bar in section["bars"]:
                phrase = " ".join(bar["annotations"])
                if phrase and phrase not in body:
                    fail(f"Missing lyric phrase from bar {bar['number']}")
    if numbers != list(range(1, 81)) or actual_chords != expected_chords:
        fail("PDF bar numbers or chord counts differ from the canonical source")
    return document


def generate(output_dir: Path, source: bytes, headers: dict, sections: list[dict]) -> tuple[list[dict], dict]:
    source_hash = hashlib.sha256(source).hexdigest()
    pdf_path = output_dir / "happy-xmas-c-akkordskema.pdf"
    build_pdf(pdf_path, headers, sections)
    document = validate_pdf(pdf_path, sections)
    images = []
    image_titles = []
    for index, page in enumerate(document, 1):
        image_path = output_dir / f"happy-xmas-c-page-{index}.jpg"
        pixmap = page.get_pixmap(matrix=fitz.Matrix(120 / 72, 120 / 72), colorspace=fitz.csRGB, alpha=False)
        pixmap.save(image_path, jpg_quality=84)
        title = f"$:/musik/assets/happy-xmas-c-page-{index}.jpg"
        image_titles.append(title)
        images.append({"title": title, "type": "image/jpeg", "text": base64.b64encode(image_path.read_bytes()).decode(),
                       "caption": f"{TITLE} - Akkordskema i C - side {index}", "source-sha256": source_hash,
                       "repertoire-work-title": TITLE, "repertoire-pdf-source": PDF_TITLE,
                       "repertoire-pdf-page": str(index), "image-width": str(pixmap.width), "image-height": str(pixmap.height)})
    pdf_record = {"title": PDF_TITLE, "type": "application/pdf", "text": base64.b64encode(pdf_path.read_bytes()).decode(),
                  "caption": "Akkordskema · C", "repertoire-work-title": TITLE, "repertoire-pdf-page-count": "2",
                  "repertoire-pdf-pages": " ".join("[[" + title + "]]" for title in image_titles),
                  "repertoire-pdf-key": "C", "repertoire-meter": "6/8", "repertoire-pdf-source": SOURCE.name,
                  "source-sha256": source_hash, "repertoire-generated": "yes", "repertoire-written-bars": "80"}
    report = {"source": str(SOURCE), "sourceSha256": source_hash, "pdf": str(pdf_path), "pdfBytes": pdf_path.stat().st_size,
              "pdfSha256": hashlib.sha256(pdf_path.read_bytes()).hexdigest(), "pages": 2, "writtenBars": 80,
              "pageBars": [[1, 40], [41, 80]], "imageTitles": image_titles, "imageDimensions": [[x["image-width"], x["image-height"]] for x in images]}
    document.close()
    return [pdf_record, *images], report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, help="Keep the generated PDF/JPG intermediates in this directory")
    parser.add_argument("--font-dir", type=Path, help="Directory containing DejaVuSans.ttf and DejaVuSans-Bold.ttf")
    parser.add_argument("--check", action="store_true", help="Reproduce and compare the committed JSON instead of writing it")
    args = parser.parse_args()
    source = SOURCE.read_bytes()
    headers, sections = parse_source(source.decode("utf-8"))
    fonts(args.font_dir)
    with tempfile.TemporaryDirectory(prefix="happy-xmas-pdf-") as temporary:
        output = args.output_dir.resolve() if args.output_dir else Path(temporary)
        output.mkdir(parents=True, exist_ok=True)
        records, report = generate(output, source, headers, sections)
        rendered = json.dumps(records, ensure_ascii=False, indent=2) + "\n"
        if args.check:
            if ASSETS.read_text() != rendered:
                fail("Committed PDF assets differ; regenerate with the same dependencies/fonts and review both pages")
        else:
            ASSETS.write_text(rendered)
        report.update(assetJson=str(ASSETS), assetJsonBytes=len(rendered.encode("utf-8")), checked=args.check)
        if args.output_dir:
            (output / "happy-xmas-c-pdf-report.json").write_text(json.dumps(report, indent=2) + "\n")
        print(json.dumps(report, ensure_ascii=False))


if __name__ == "__main__":
    main()
