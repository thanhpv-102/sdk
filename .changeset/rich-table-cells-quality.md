---
"@templatical/quality": patch
---

Read table cells by their format. The compatibility scan reads cells as HTML only when the table has `cellFormat: "html"`, so markup-like text in a legacy plain-text cell no longer reports email features. The low-text rule counts a legacy cell's text as written. Links in the cells of a `cellFormat: "html"` table go through the link rules, such as `link.javascript-protocol`, the same as links in a paragraph.
