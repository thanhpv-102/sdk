---
"@templatical/renderer": minor
---

Render rich table cells with `colspan` and `rowspan`:

- A table with `cellFormat: "html"` renders each cell's HTML through the same pipeline as a paragraph block (merge tags, blank-line fill, inline font families, Outlook line height). The table's `mj-text` carries the `tpl-rich-text` classes, so paragraphs inside a cell get the paragraph gap and no extra margin after the last one. A blank cell renders `&nbsp;` so it keeps its height. Tables without `cellFormat` still escape cells as plain text.
- Cells read their position from `buildTableGrid`, and a cell emits `colspan` or `rowspan` only when the clamped span is greater than 1. A cell placed past the 1000-column bound is skipped.
- Paragraph output is unchanged: paragraphs and HTML cells share one internal rich-text helper.
