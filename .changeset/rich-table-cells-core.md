---
"@templatical/core": minor
---

Add rich table cell support to the core editor:

- `convertTableCellFormat(blockId)` converts a legacy plain-text table to rich-text cells in one mutation: every cell becomes paragraph HTML, `cellFormat` becomes `"html"`, and every locale override of a cell's content is converted too. Translations that were up to date with the plain-text source stay up to date. It runs only in the default language, and does nothing for a table that is already `html`, a block that is not a table, or a block another session has locked. Without collaboration it is one undo step; with collaboration it syncs as an ordinary batch.
