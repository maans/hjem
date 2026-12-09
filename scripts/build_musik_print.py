#!/usr/bin/env python3
"""Build readable A4 chord and rhythmic-slash PDF sheets from a Forge ABC file.
Only source chords are printed; no melody is invented.
"""
from pathlib import Path
import re
import sys
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

WIDTH, HEIGHT = A4
MARGIN = 42
INK = HexColor("#18373d")
GREEN = HexColor("#1b6359")
MUTED = HexColor("#5b6b6d")
EDGE = HexColor("#cbdad7")
BG = HexColor("#f6f9f8")
FONT, BOLD = "Helvetica", "Helvetica-Bold"
font_dir = Path("/usr/share/fonts/truetype/dejavu")
if font_dir.is_dir():
    pdfmetrics.registerFont(TTFont("Musik", str(font_dir/"DejaVuSans.ttf")))
    pdfmetrics.registerFont(TTFont("MusikBold", str(font_dir/"DejaVuSans-Bold.ttf")))
    FONT, BOLD = "Musik", "MusikBold"

def parse_abc(text):
    sections = []
    current = None
    for line in text.splitlines():
        if line.startswith("P:"):
            current = {"title": line[2:].strip(), "bars": []}
            sections.append(current)
        elif current is not None and '"' in line:
            for fragment in re.split(r"\|+", line):
                events = re.findall(r'"([^"]+)"z(\d*)', fragment)
                if not events:
                    continue
                count = 0
                chords = []
                for chord, length in events:
                    duration = int(length or 1)
                    chords.append((chord, count, duration))
                    count += duration
                if count != 4:
                    raise ValueError(f"Incorrect meter in {current['title']}: {fragment!r}, {count}/4")
                current["bars"].append(chords)
    if sum(len(s["bars"]) for s in sections) != 34:
        raise ValueError("Incomplete source chart")
    return sections

def header(c, kind, page):
    c.setFillColor(INK)
    c.setFont(BOLD, 18)
    c.drawString(MARGIN, HEIGHT-45, "Lille store verden")
    c.setFont(FONT, 10)
    c.setFillColor(GREEN)
    c.drawRightString(WIDTH-MARGIN, HEIGHT-43, "EM  ·  "+kind.upper())
    c.setFillColor(MUTED)
    c.setFont(FONT, 8.5)
    c.drawString(MARGIN, HEIGHT-63, "Efterskolesangbogen nr. 128  ·  Fra F#m til Em")
    c.drawString(MARGIN, HEIGHT-76, "Akkord- og taktskema uden transskriberet melodi. Taktstreger efter håndskrevet ark.")
    c.setStrokeColor(EDGE)
    c.line(MARGIN, HEIGHT-87, WIDTH-MARGIN, HEIGHT-87)
    c.setFillColor(MUTED)
    c.setFont(FONT, 8)
    c.drawString(MARGIN, 24, "Aftal rækkefølge og gentagelser ud fra kildens formtegn.")
    c.drawRightString(WIDTH-MARGIN, 24, str(page))

def chord_pdf(dest, sections):
    c = canvas.Canvas(str(dest), pagesize=A4, pageCompression=1)
    c.setTitle("Lille store verden - Akkordark Em")
    y, page = HEIGHT-105, 1
    header(c, "Akkordark", page)
    cell_width = (WIDTH-2*MARGIN)/3
    for section in sections:
        if y-80 < 54:
            c.showPage()
            page += 1
            header(c, "Akkordark", page)
            y = HEIGHT-105
        y -= 13
        c.setFillColor(GREEN)
        c.setFont(BOLD, 11)
        c.drawString(MARGIN, y, section["title"])
        y -= 14
        for offset in range(0, len(section["bars"]), 3):
            if y-39 < 52:
                c.showPage()
                page += 1
                header(c, "Akkordark", page)
                y = HEIGHT-108
                c.setFillColor(GREEN)
                c.setFont(BOLD, 9)
                c.drawString(MARGIN, y, section["title"]+" (fortsat)")
                y -= 18
            for index, events in enumerate(section["bars"][offset:offset+3]):
                x = MARGIN+index*cell_width
                c.setFillColor(BG)
                c.roundRect(x+1.5, y-35, cell_width-3, 34, 4, fill=1, stroke=0)
                c.setStrokeColor(EDGE)
                c.roundRect(x+1.5, y-35, cell_width-3, 34, 4, fill=0, stroke=1)
                c.setFont(BOLD, 7.6 if len(events)>2 else 12)
                c.setFillColor(INK)
                if len(events) == 1:
                    c.drawCentredString(x+cell_width/2, y-22, events[0][0])
                else:
                    for chord, beat, duration in events:
                        position = x+5+(beat+duration/2)*(cell_width-10)/4
                        c.drawCentredString(position, y-22, chord)
            y -= 39
        y -= 13
    c.save()

def note_pdf(dest, sections):
    c = canvas.Canvas(str(dest), pagesize=A4, pageCompression=1)
    c.setTitle("Lille store verden - Rytmisk nodeark Em")
    page, y = 1, HEIGHT-104
    header(c, "Rytmisk nodeark", page)
    cell_width = (WIDTH-2*MARGIN)/3
    for section in sections:
        if y-115 < 52:
            c.showPage()
            page += 1
            header(c, "Rytmisk nodeark", page)
            y = HEIGHT-105
        y -= 16
        c.setFont(BOLD, 11)
        c.setFillColor(GREEN)
        c.drawString(MARGIN, y, section["title"])
        y -= 21
        for offset in range(0, len(section["bars"]), 3):
            if y-82 < 57:
                c.showPage()
                page += 1
                header(c, "Rytmisk nodeark", page)
                y = HEIGHT-105
                c.setFont(BOLD, 9)
                c.setFillColor(GREEN)
                c.drawString(MARGIN, y, section["title"]+" (fortsat)")
                y -= 22
            for index, events in enumerate(section["bars"][offset:offset+3]):
                x = MARGIN+index*cell_width
                bottom = y-39
                c.setStrokeColor(HexColor("#718381"))
                c.setLineWidth(.55)
                for line in range(5):
                    height = bottom+line*7
                    c.line(x+3, height, x+cell_width-3, height)
                if index == 0:
                    c.setLineWidth(1)
                    c.line(x+3, bottom, x+3, bottom+28)
                c.setLineWidth(1.2)
                c.line(x+cell_width-3, bottom, x+cell_width-3, bottom+28)
                for beat in range(4):
                    px = x+10+(beat+.5)*(cell_width-20)/4
                    py = bottom+14
                    c.setStrokeColor(INK)
                    c.setLineWidth(1.9)
                    c.line(px-4.1, py-7, px+3.1, py+7)
                c.setFillColor(INK)
                c.setFont(BOLD, 7.8 if len(events)>2 else 11)
                for chord, beat, duration in events:
                    px = x+10+(beat+duration/2)*(cell_width-20)/4
                    c.drawCentredString(px, bottom+36, chord)
            y -= 82
        y -= 5
    c.save()

def main():
    abc = Path(sys.argv[1])
    target = Path(sys.argv[2])
    target.mkdir(parents=True, exist_ok=True)
    sections = parse_abc(abc.read_text(encoding="utf-8"))
    chord_pdf(target/"lille-store-verden-em-akkorder.pdf", sections)
    note_pdf(target/"lille-store-verden-em-noder.pdf", sections)
    print("Created both printable PDFs from", sum(len(s["bars"]) for s in sections), "ABC bars")

if __name__ == "__main__":
    main()
