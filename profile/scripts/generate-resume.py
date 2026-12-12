"""Generate the public résumé PDF from the reviewed Markdown CV.

The Markdown source is a tracked copy of sayedstack-source/CV.md. Keep it in
sync when the public CV changes, then run:

    uv run --with reportlab python scripts/generate-resume.py
"""

from __future__ import annotations

import html
import re
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "src" / "data" / "current-cv.md"
OUTPUT = ROOT / "public" / "resume" / "elsayed-abdulrahman-resume.pdf"

INK = colors.HexColor("#1e1d1a")
MUTED = colors.HexColor("#625f59")
CORAL = colors.HexColor("#c95840")
YELLOW = colors.HexColor("#ffd54b")
PAPER = colors.HexColor("#fffefa")
PAGE_W, PAGE_H = A4

TOKEN = re.compile(r"\[([^\]]+)\]\((https?://[^)]+|mailto:[^)]+)\)|\*\*([^*]+)\*\*")


def plain(value: str) -> str:
    """Keep standard PDF fonts and extracted text readable."""
    return (
        value.replace("—", " - ")
        .replace("–", "-")
        .replace("‑", "-")
        .replace("·", " | ")
        .replace("’", "'")
        .replace("“", '"')
        .replace("”", '"')
    )


def markup(value: str) -> str:
    value = plain(value)
    parts: list[str] = []
    offset = 0
    for token in TOKEN.finditer(value):
        parts.append(html.escape(value[offset : token.start()]))
        if token.group(1) is not None:
            label = html.escape(token.group(1))
            url = html.escape(token.group(2), quote=True)
            parts.append(f'<link href="{url}" color="#a14331"><u>{label}</u></link>')
        else:
            parts.append(f"<b>{html.escape(token.group(3))}</b>")
        offset = token.end()
    parts.append(html.escape(value[offset:]))
    return "".join(parts)


styles = {
    "name": ParagraphStyle("Name", fontName="Helvetica-Bold", fontSize=23, leading=27, textColor=INK, spaceAfter=5),
    "contact": ParagraphStyle("Contact", fontName="Helvetica", fontSize=9, leading=13, textColor=MUTED, spaceAfter=13),
    "section": ParagraphStyle("Section", fontName="Helvetica-Bold", fontSize=11, leading=14, textColor=CORAL, spaceBefore=15, spaceAfter=7, keepWithNext=True),
    "position": ParagraphStyle("Position", fontName="Helvetica-Bold", fontSize=11, leading=15, textColor=INK, spaceAfter=6, keepWithNext=True),
    "heading": ParagraphStyle("Heading", fontName="Helvetica-Bold", fontSize=11, leading=15, textColor=INK, spaceBefore=9, spaceAfter=4, keepWithNext=True),
    "body": ParagraphStyle("Body", fontName="Helvetica", fontSize=9.5, leading=14, textColor=INK, spaceAfter=6),
    "role": ParagraphStyle("Role", fontName="Helvetica", fontSize=9.2, leading=13, textColor=MUTED, spaceAfter=4, keepWithNext=True),
    "bullet": ParagraphStyle("Bullet", fontName="Helvetica", fontSize=9.2, leading=13.5, textColor=INK, leftIndent=11, firstLineIndent=-9, spaceAfter=4),
}


def draw_page(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(PAPER)
    canvas.rect(0, 0, PAGE_W, PAGE_H, fill=1, stroke=0)
    canvas.setFillColor(YELLOW)
    canvas.rect(0, PAGE_H - 12, PAGE_W, 12, fill=1, stroke=0)
    canvas.setStrokeColor(INK)
    canvas.setLineWidth(0.6)
    canvas.line(43, 37, PAGE_W - 43, 37)
    canvas.setFillColor(MUTED)
    canvas.setFont("Helvetica", 8)
    canvas.drawString(43, 25, "Elsayed Abdulrahman | Munich, Germany")
    canvas.drawRightString(PAGE_W - 43, 25, str(doc.page))
    canvas.restoreState()


def make_pdf():
    markdown = SOURCE.read_text(encoding="utf-8")
    if "### SayedStack" not in markdown or "sayedstack-source/tree/main/architecture" not in markdown:
        raise ValueError("The public CV copy is missing the SayedStack project or component links")

    story = []
    section = ""
    for raw in markdown.splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith("# "):
            story.append(Paragraph(markup(line[2:]), styles["name"]))
        elif line.startswith("## "):
            section = line[3:]
            story.append(Paragraph(markup(section.upper()), styles["section"]))
            rule = HRFlowable(width="100%", thickness=0.6, color=INK, spaceAfter=5)
            rule.keepWithNext = True
            story.append(rule)
        elif line.startswith("### "):
            story.append(Paragraph(markup(line[4:]), styles["heading"]))
        elif line.startswith("- "):
            story.append(Paragraph("&#8226; " + markup(line[2:]), styles["bullet"]))
        elif line.startswith("Munich, Germany"):
            contacts = line.replace(
                "el.sid.kamal.1999@gmail.com",
                "[el.sid.kamal.1999@gmail.com](mailto:el.sid.kamal.1999@gmail.com)",
            ).replace(
                "sayedstack.com", "[sayedstack.com](https://sayedstack.com/)"
            ).replace(
                "github.com/elsayed85", "[github.com/elsayed85](https://github.com/elsayed85)"
            ).replace(
                "linkedin.com/in/elsayed85",
                "[linkedin.com/in/elsayed85](https://www.linkedin.com/in/elsayed85/)",
            )
            story.append(Paragraph(markup(contacts), styles["contact"]))
        elif line.startswith("**") and " · " in line and section == "Experience":
            story.append(Paragraph(markup(line), styles["role"]))
        elif section == "Summary" and line.startswith("Senior AI Agents"):
            story.append(Paragraph(markup(line), styles["position"]))
        else:
            story.append(Paragraph(markup(line), styles["body"]))

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    doc = SimpleDocTemplate(
        str(OUTPUT),
        pagesize=A4,
        leftMargin=43,
        rightMargin=43,
        topMargin=43,
        bottomMargin=50,
        title="Elsayed Abdulrahman - CV",
        author="Elsayed Abdulrahman",
    )
    doc.build(story, onFirstPage=draw_page, onLaterPages=draw_page)
    print(OUTPUT)


if __name__ == "__main__":
    make_pdf()
