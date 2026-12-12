#!/usr/bin/env python3

import re
import sys
from pathlib import Path

import vtracer


def main() -> int:
    if len(sys.argv) != 4:
        print("Usage: vectorize-avatar.py INPUT.png OUTPUT.svg NAME", file=sys.stderr)
        return 2

    source = Path(sys.argv[1])
    output = Path(sys.argv[2])
    name = sys.argv[3]
    output.parent.mkdir(parents=True, exist_ok=True)

    config = vtracer.Config(
        clustering="color-cluster",
        hierarchical="stacked",
        mode="spline",
        filter_speckle=6,
        color_precision=8,
        layer_difference=16,
        corner_threshold=60,
        length_threshold=4.0,
        max_iterations=10,
        splice_threshold=45,
        path_precision=3,
        max_colors=8,
        optimize=1,
    )
    vtracer.convert_file(str(source), str(output), config)
    svg = output.read_text()
    style = """<style>
.avatar-ink{fill:#0e1111}.avatar-paper{fill:#fdfdfd}
.avatar-art{transform-box:fill-box;transform-origin:center;transition:transform .45s cubic-bezier(.2,.8,.2,1)}
.avatar:hover .avatar-art{transform:translateY(-10px) rotate(-1deg) scale(1.015)}
@media (prefers-color-scheme:dark){.avatar-ink{fill:#8ea6d8}.avatar-paper{fill:#171a1d}}
@media (prefers-reduced-motion:reduce){.avatar-art{transition:none}.avatar:hover .avatar-art{transform:none}}
</style>"""
    root = (
        f'<svg class="avatar avatar--{name}" version="1.1" '
        'xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" '
        f'viewBox="0 0 1200 1200" role="img" aria-label="{name} avatar">\n{style}\n'
        '<g class="avatar-art">'
    )
    svg = re.sub(r'<svg version="1\.1" xmlns="http://www\.w3\.org/2000/svg" width="1200" height="1200">', root, svg, count=1)

    def classify_color(match: re.Match[str]) -> str:
        color = match.group(1)
        channels = [int(color[index:index + 2], 16) for index in (0, 2, 4)]
        return 'class="avatar-ink"' if sum(channels) / 3 < 128 else 'class="avatar-paper"'

    svg = re.sub(r'fill="#([0-9A-Fa-f]{6})"', classify_color, svg)
    svg = svg.replace("</svg>", "</g>\n</svg>")
    output.write_text(svg)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
