"""Generate the tracked one-page English résumé from site identity and career data.

Run with a Python environment that includes reportlab, for example the bundled
Codex workspace Python. The PDF is saved once in public/ and served statically.
"""

import json
import subprocess
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from reportlab.pdfgen import canvas


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public" / "resume" / "elsayed-abdulrahman-resume.pdf"
DATA = json.loads(subprocess.check_output(["node", "scripts/resume-data.mjs"], cwd=ROOT))

INK = colors.HexColor("#1e1d1a")
MUTED = colors.HexColor("#625f59")
YELLOW = colors.HexColor("#ffd54b")
CORAL = colors.HexColor("#f07458")
PAPER = colors.HexColor("#fffefa")
PAGE_W, PAGE_H = A4
LEFT = 48
RIGHT = PAGE_W - 48
WIDTH = RIGHT - LEFT


def clean(value):
    return value.replace("—", "-").replace("–", "-").replace("’", "'").replace("·", "|")


def wrapped(pdf, value, x, y, width, *, font="Helvetica", size=10, leading=15, color=INK):
    pdf.setFont(font, size)
    pdf.setFillColor(color)
    for line in simpleSplit(clean(value), font, size, width):
        pdf.drawString(x, y, line)
        y -= leading
    return y


def section(pdf, label, y):
    pdf.setStrokeColor(INK)
    pdf.setLineWidth(1)
    pdf.line(LEFT, y + 12, RIGHT, y + 12)
    pdf.setFont("Helvetica-Bold", 9)
    pdf.setFillColor(CORAL)
    pdf.drawString(LEFT, y - 2, label.upper())
    return y - 26


def make_pdf():
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    pdf = canvas.Canvas(str(OUTPUT), pagesize=A4)
    pdf.setTitle("Elsayed Abdulrahman - Resume")
    pdf.setAuthor(DATA["identity"]["name"])
    pdf.setFillColor(PAPER)
    pdf.rect(0, 0, PAGE_W, PAGE_H, fill=1, stroke=0)
    pdf.setFillColor(YELLOW)
    pdf.rect(0, PAGE_H - 16, PAGE_W, 16, fill=1, stroke=0)

    identity = DATA["identity"]
    y = PAGE_H - 62
    pdf.setFillColor(INK)
    pdf.setFont("Helvetica-Bold", 25)
    pdf.drawString(LEFT, y, identity["name"])
    y -= 25
    pdf.setFont("Helvetica-Bold", 11)
    pdf.drawString(LEFT, y, "Senior AI Engineer · Team Lead")
    pdf.setFillColor(MUTED)
    pdf.setFont("Helvetica", 10)
    pdf.drawRightString(RIGHT, y, identity["location"])
    y -= 23

    contacts = [
        (identity["email"], "mailto:" + identity["email"]),
        ("github.com/elsayed85", identity["github"]),
        ("linkedin.com/in/elsayed85", identity["linkedin"]),
    ]
    x = LEFT
    pdf.setFillColor(INK)
    pdf.setFont("Helvetica", 9)
    for label, url in contacts:
        width = pdf.stringWidth(label, "Helvetica", 9)
        pdf.drawString(x, y, label)
        pdf.linkURL(url, (x, y - 2, x + width, y + 10), relative=0)
        x += width + 23
    y -= 42

    y = section(pdf, "Profile", y)
    y = wrapped(pdf, identity["resumeSummary"], LEFT, y, WIDTH, size=10, leading=15)
    y -= 18

    y = section(pdf, "Core skills", y)
    y = wrapped(pdf, " · ".join(identity["resumeSkills"]), LEFT, y, WIDTH, size=9, leading=13)
    y -= 16

    y = section(pdf, "Experience", y)
    for group in DATA["groups"]:
        pdf.setFillColor(INK)
        pdf.setFont("Helvetica-Bold", 11)
        pdf.drawString(LEFT, y, clean(group["name"]))
        pdf.setFont("Helvetica", 9)
        pdf.setFillColor(MUTED)
        pdf.drawRightString(RIGHT, y, clean(group["meta"]))
        y -= 16
        for role in group["roles"]:
            pdf.setFont("Helvetica-Bold", 9.5)
            pdf.setFillColor(INK)
            pdf.drawString(LEFT + 10, y, clean(role["title"]))
            pdf.setFont("Helvetica", 8.5)
            pdf.setFillColor(MUTED)
            pdf.drawRightString(RIGHT, y, clean(role["period"]))
            y -= 13
            if role["summary"]:
                y = wrapped(pdf, role["summary"], LEFT + 10, y, WIDTH - 10, size=9, leading=12, color=MUTED)
            for bullet in role["bullets"]:
                pdf.setFillColor(CORAL)
                pdf.circle(LEFT + 13, y + 3, 1.8, fill=1, stroke=0)
                y = wrapped(pdf, bullet, LEFT + 20, y, WIDTH - 20, size=9, leading=12, color=MUTED)
            y -= 5
        y -= 8

    education = DATA["education"]
    y = section(pdf, "Education", y)
    pdf.setFont("Helvetica-Bold", 10)
    pdf.setFillColor(INK)
    pdf.drawString(LEFT, y, f"{education['degree']}, {education['school']}")
    pdf.setFont("Helvetica", 9)
    pdf.setFillColor(MUTED)
    pdf.drawRightString(RIGHT, y, clean(f"{education['years']} · {education['grade']}"))
    y -= 10

    pdf.setStrokeColor(INK)
    pdf.line(LEFT, 43, RIGHT, 43)
    pdf.setFont("Helvetica", 8)
    pdf.setFillColor(MUTED)
    pdf.drawString(LEFT, 29, clean("Full experience and writing: see the portfolio and linkedin.com/in/elsayed85."))
    if y < 65:
        raise RuntimeError(f"Résumé content reached the footer: y={y}")
    pdf.save()
    print(OUTPUT)


if __name__ == "__main__":
    make_pdf()
