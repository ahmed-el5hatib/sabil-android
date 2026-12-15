"""Renders the app icon from the wordmark.

The mark is سَبِيل set in Aref Ruqaa, gold on a navy squircle tile, with a short
gold rule beneath the word. Everything is drawn from the font, so the exports
are crisp at every size; no bitmap is ever upscaled.

Diacritics are kept from 64 px up. Below that the harakat collapse into the
letters, so the small sizes carry the bare word.

    python3 scripts/make-icons.py

Needs Pillow with raqm (Arabic shaping).
"""
import base64
import pathlib
import struct
import subprocess

from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONT = ROOT / 'src/renderer/src/assets/fonts/ArefRuqaa-Regular.ttf'
NAVY = (20, 33, 61, 255)
GOLD = (201, 162, 39, 255)
WORD = 'سَبِيل'
WORD_BARE = 'سبيل'
S = 1024


def word_layer(text: str, width_ratio: float) -> Image.Image:
    """The word rendered once, cropped to its ink, scaled to the wanted width."""
    size = 300
    canvas = Image.new('RGBA', (size * 8, size * 4), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.truetype(str(FONT), size)
    draw.text((size, size), text, font=font, fill=GOLD, language='ar', direction='rtl',
              stroke_width=int(size * 0.01), stroke_fill=GOLD)
    ink = canvas.crop(canvas.getbbox())
    target = int(S * width_ratio)
    scale = target / ink.width
    return ink.resize((target, max(1, int(ink.height * scale))), Image.LANCZOS)


def render(size: int, tashkeel: bool = True) -> Image.Image:
    scale = size / S
    image = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    margin = int(14 * scale)
    draw.rounded_rectangle([margin, margin, size - margin, size - margin],
                           radius=int(210 * scale), fill=NAVY)
    word = word_layer(WORD if tashkeel else WORD_BARE, 0.58 if tashkeel else 0.54)
    if size != S:
        word = word.resize((max(1, int(word.width * scale)), max(1, int(word.height * scale))), Image.LANCZOS)
    top = int((size - word.height) / 2) - int(40 * scale)
    image.alpha_composite(word, (int((size - word.width) / 2), top))
    bar_w = int(size * 0.24)
    bar_y = top + word.height + int(46 * scale)
    draw.rounded_rectangle(
        [size / 2 - bar_w / 2, bar_y, size / 2 + bar_w / 2, bar_y + max(2, int(10 * scale))],
        radius=max(1, int(5 * scale)),
        fill=GOLD,
    )
    return image


def write_ico(path: pathlib.Path, frames: list[tuple[int, Image.Image]]) -> None:
    """A multi-size .ico where each frame is its own render, not a downscale."""
    payloads = []
    for size, image in frames:
        buffer = pathlib.Path(f'{path}.{size}.png')
        image.save(buffer)
        payloads.append((size, buffer.read_bytes()))
        buffer.unlink()
    header = struct.pack('<HHH', 0, 1, len(payloads))
    offset = 6 + 16 * len(payloads)
    entries = b''
    for size, data in payloads:
        entries += struct.pack('<BBBBHHII', size % 256, size % 256, 0, 0, 1, 32, len(data), offset)
        offset += len(data)
    path.write_bytes(header + entries + b''.join(data for _, data in payloads))


def svg() -> str:
    """The vector master: the same word, the font embedded as a subset."""
    subset = ROOT / 'build/.logo-font.ttf'
    unicodes = ','.join(f'U+{ord(char):04X}' for char in sorted(set(WORD)))
    subprocess.run(
        ['pyftsubset', str(FONT), f'--unicodes={unicodes}', '--layout-features=*',
         f'--output-file={subset}', '--no-hinting'],
        check=True,
    )
    data = base64.b64encode(subset.read_bytes()).decode('ascii')
    subset.unlink()
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="1024" height="1024">
  <defs>
    <style>
      @font-face {{
        font-family: 'ArefRuqaaSubset';
        src: url(data:font/ttf;base64,{data}) format('truetype');
      }}
      .word {{ font-family: 'ArefRuqaaSubset', 'Aref Ruqaa', serif; font-size: 40px; }}
    </style>
  </defs>
  <rect x="1.4" y="1.4" width="97.2" height="97.2" rx="20.5" fill="#14213D"/>
  <text class="word" x="50" y="57" text-anchor="middle" fill="#C9A227" stroke="#C9A227"
        stroke-width="0.4" paint-order="stroke">{WORD}</text>
  <rect x="38" y="70" width="24" height="1.2" rx="0.6" fill="#C9A227"/>
</svg>
'''


def main() -> None:
    for folder in ('resources', 'build', 'assets'):
        (ROOT / folder).mkdir(exist_ok=True)

    master = render(S)
    master.save(ROOT / 'resources/icon.png')
    for size in (512, 256, 128, 64):
        master.resize((size, size), Image.LANCZOS).save(ROOT / f'assets/icon-{size}.png')
    for size in (48, 32, 24, 16):
        render(size, tashkeel=False).save(ROOT / f'assets/icon-{size}.png')
    write_ico(ROOT / 'build/icon.ico', [(256, master.resize((256, 256), Image.LANCZOS)),
                                        (128, master.resize((128, 128), Image.LANCZOS)),
                                        (64, master.resize((64, 64), Image.LANCZOS)),
                                        (48, render(48, tashkeel=False)),
                                        (32, render(32, tashkeel=False)),
                                        (16, render(16, tashkeel=False))])
    (ROOT / 'assets/logo.svg').write_text(svg(), encoding='utf-8')
    print('icons written')


if __name__ == '__main__':
    main()
