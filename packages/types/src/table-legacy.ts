import type { TableBlock } from "./blocks";
import type { BlockLocaleLayer, LocalizedText } from "./localization";
import { sourceHash } from "./localization";
import { plainTextToRichText } from "./rich-text";

/** A locale text key for one cell's content: `rows.<rowId>.cells.<cellId>.content`. */
const CELL_CONTENT_KEY = /^rows\.([^.]+)\.cells\.([^.]+)\.content$/;

/** Stored JSON can hold `null` or nothing where a cell's text belongs. */
function cellText(content: unknown): string {
  return typeof content === "string" ? content : "";
}

/**
 * Converts a legacy plain-text table to rich-text cells, in one update.
 *
 * Every cell's text becomes paragraph rich text, `cellFormat` becomes
 * `"html"`, and every locale override of a cell's content is converted too,
 * because the flag lives on the base block and an unconverted override would
 * otherwise be read as HTML.
 *
 * The conversion is invisible to translation status: an override that was up
 * to date with the old plain-text source gets its `sourceHash` recomputed
 * against the converted source, and a stale one stays stale. An override
 * whose base cell no longer exists is converted and keeps its hash.
 *
 * The block is never mutated. A block already in the html format comes back
 * as it is, and `l10n` is returned only when the block has one.
 */
export function convertLegacyTableCells(
  block: TableBlock,
): Pick<TableBlock, "rows" | "cellFormat" | "l10n"> {
  if (block.cellFormat === "html") {
    return {
      rows: block.rows,
      cellFormat: block.cellFormat,
      ...(block.l10n === undefined ? {} : { l10n: block.l10n }),
    };
  }

  const baseText = new Map<string, string>();
  const rows = block.rows.map((row) => ({
    ...row,
    cells: row.cells.map((cell) => {
      const text = cellText(cell.content);
      baseText.set(`rows.${row.id}.cells.${cell.id}.content`, text);
      return { ...cell, content: plainTextToRichText(text) };
    }),
  }));

  if (block.l10n === undefined) {
    return { rows, cellFormat: "html" };
  }

  const l10n: Record<string, BlockLocaleLayer> = {};
  for (const [locale, layer] of Object.entries(block.l10n)) {
    if (layer.text === undefined) {
      l10n[locale] = { ...layer };
      continue;
    }
    const text: Record<string, LocalizedText> = {};
    for (const [key, entry] of Object.entries(layer.text)) {
      text[key] = CELL_CONTENT_KEY.test(key)
        ? convertEntry(entry, baseText.get(key))
        : entry;
    }
    l10n[locale] = { ...layer, text };
  }
  return { rows, cellFormat: "html", l10n };
}

function convertEntry(
  entry: LocalizedText,
  oldBase: string | undefined,
): LocalizedText {
  const upToDate =
    oldBase !== undefined && entry.sourceHash === sourceHash(oldBase);
  return {
    value: plainTextToRichText(cellText(entry.value)),
    sourceHash: upToDate
      ? sourceHash(plainTextToRichText(oldBase))
      : entry.sourceHash,
  };
}
