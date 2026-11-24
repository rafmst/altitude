ALTITUDE LOOP BOLD — VERSION 1.000

An installable custom display typeface built from the approved Altitude Loop concept specimen.
One weight: Bold (700).

FILES
AltitudeLoop-Bold.ttf    TrueType desktop font. Open to install through your system font manager.
AltitudeLoop-Bold.otf    OpenType/CFF desktop alternative. Install either TTF or OTF, not both.
AltitudeLoop-Bold.woff2  Webfont. Use with the included CSS or preview.html.
specimen.png            A specimen rendered from the actual TTF, not a concept image.
preview.html            Live specimen and typing preview. Serve this folder with a local HTTP server if your browser blocks file-based font loading.
source/                 Editable SVG glyphs, kerning and metrics, build script, original approved concept.

CHARACTERS
abcdefghijklmnopqrstuvwxyz
0123456789
-  –  —  '  ’  *
Space U+0020 is included. No uppercase mappings, accents, or other punctuation are included.
43 encoded characters, including space; 44 font glyphs, including the required missing-character box.

DESIGN AND SPACING
The lowercase forms, digits, and symbols are vectorized from the approved specimen, with smoothed curves, consistent vertical metrics, proportional advances, and pair kerning. This is a bold display face intended for headings and short text.

BUILD
Python 3.11 or newer with fonttools, brotli, Pillow, and numpy:
  python -m pip install fonttools brotli Pillow numpy
  python source/build_font.py

The source script recreates TTF, OTF, WOFF2 and editable glyph outlines.
