---
"@templatical/import-mjml": minor
---

Import tables as rich-text cells. Both `mj-table` and a table inside `mj-text` (what the renderer exports) now produce `cellFormat: "html"` tables that keep each cell's `colspan`, `rowspan` and formatting: bold, italic, underline, strike, links, sub/superscript, lists, alignment, and span color, size, font, background, line height and letter spacing. Other markup in a cell is unwrapped, keeping its text, and the table is reported `approximated`; so is a link with an unsafe `href`. A table, in `mj-table` or in `mj-text`, whose cells hold an image or a nested table is imported as an html block and reported `html-fallback`, so the image is kept. The table-wide border color and width, cell padding and header background are read back when every cell agrees on them. A table rendered from rich cells imports back with the same rows, cells, spans, table-wide styles and blank paragraphs.
