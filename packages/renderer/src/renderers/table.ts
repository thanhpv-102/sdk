import type {
  TableBlock,
  TableCellData,
  TableGridCell,
} from "@templatical/types";
import {
  PARAGRAPH_LINE_HEIGHT,
  RICH_TEXT_SPACING,
  buildTableGrid,
  isBlankRichText,
} from "@templatical/types";
import type { RenderContext } from "../render-context";
import {
  escapeAttr,
  escapeCssValue,
  escapeFontFamily,
  escapeHtml,
  convertMergeTagsToValues,
} from "../escape";
import { toPaddingString } from "../padding";
import { bgAttr } from "../utils";
import { isHiddenOnAll, getCssClassAttr } from "../visibility";
import { outlookLineHeightPx } from "../outlook-line-height";
import { RICH_TEXT_CSS_CLASS, richTextGapClass } from "../rich-text";
import { renderRichTextHtml } from "../rich-text-html";

/**
 * Render a table block to MJML markup.
 * Uses mj-text wrapping an HTML <table> with styled <tr>/<td> elements.
 */
export function renderTable(block: TableBlock, context: RenderContext): string {
  if (isHiddenOnAll(block)) {
    return "";
  }

  if (block.rows.length === 0) {
    return "";
  }

  const padding = toPaddingString(block.styles.padding);
  const bgColor = bgAttr(block.styles.backgroundColor, "container");
  // HTML cells hold paragraphs, so the block takes the paragraph rich-text
  // classes: the head rules then reset and space the `<p>` inside each cell.
  const cssClassAttr =
    block.cellFormat === "html"
      ? getCssClassAttr(block, [
          RICH_TEXT_CSS_CLASS,
          richTextGapClass(RICH_TEXT_SPACING.paragraphGap),
        ])
      : getCssClassAttr(block);
  const fontFamilyAttr = renderFontFamilyAttr(block.fontFamily, context);
  const fontSize = block.fontSize;
  // Emit the color only when set; otherwise the `mj-text` (and its cells,
  // which carry no color of their own) inherit the document `textColor`.
  const colorAttr = block.color ? `\n  color="${escapeAttr(block.color)}"` : "";
  const align = escapeAttr(block.textAlign);

  const tableHtml = renderTableElement(block, context);

  return `<mj-text
  font-size="${escapeAttr(String(fontSize))}px"${colorAttr}
  align="${align}"
  line-height="${PARAGRAPH_LINE_HEIGHT}"
  padding="${padding}"${bgColor}${fontFamilyAttr}${cssClassAttr}
>${tableHtml}</mj-text>`;
}

function renderTableElement(block: TableBlock, context: RenderContext): string {
  const borderColor = escapeCssValue(block.borderColor);
  const borderWidth = block.borderWidth;

  const tableStyle = "width: 100%; border-collapse: collapse;";

  // Cells come from the grid so spans are clamped exactly as the editor shows
  // them. Every grid row gets a `<tr>`, even one fully covered by rowspans
  // from above, so each rowspan keeps the row count it was clamped to.
  const grid = buildTableGrid(block);
  const cellsByRow: string[] = Array.from({ length: grid.rowCount }, () => "");

  for (const placed of grid.cells) {
    // A cell placed past the grid's column bound covers no slot.
    if (placed.colspan === 0) continue;
    const isHeader = block.hasHeaderRow && placed.row === 0;
    cellsByRow[placed.row] += renderCell(
      placed,
      block,
      context,
      isHeader,
      borderColor,
      borderWidth,
    );
  }

  const rowsHtml = cellsByRow.map((cells) => `<tr>${cells}</tr>`).join("");

  return `<table style="${tableStyle}">${rowsHtml}</table>`;
}

function renderCell(
  placed: TableGridCell,
  block: TableBlock,
  context: RenderContext,
  isHeader: boolean,
  borderColor: string,
  borderWidth: number,
): string {
  const cellPadding = block.cellPadding;

  const styles: string[] = [
    `border: ${escapeCssValue(String(borderWidth))}px solid ${borderColor}`,
    `padding: ${escapeCssValue(String(cellPadding))}px`,
  ];

  if (isHeader) {
    styles.push("font-weight: bold");

    if (block.headerBackgroundColor) {
      styles.push(
        `background-color: ${escapeCssValue(block.headerBackgroundColor)}`,
      );
    }
  }

  const alt = outlookLineHeightPx(PARAGRAPH_LINE_HEIGHT, block.fontSize);
  if (alt !== null) styles.push(`mso-line-height-alt:${alt}`);

  const styleAttr = styles.join("; ");
  const content = renderCellContent(placed.cell, block, context);

  const tag = isHeader ? "th" : "td";
  const spanAttrs =
    (placed.colspan > 1 ? ` colspan="${placed.colspan}"` : "") +
    (placed.rowspan > 1 ? ` rowspan="${placed.rowspan}"` : "");

  return `<${tag}${spanAttrs} style="${styleAttr}">${content}</${tag}>`;
}

/**
 * A cell's content as email HTML.
 *
 * With `cellFormat: "html"` a cell holds rich text and goes through the
 * paragraph pipeline. Without it, a cell holds plain text and is escaped like
 * menu and button labels. Merge tags are resolved before escaping:
 * convertMergeTagsToValues matches a literal `<span`, so escaping first would
 * turn the span into `&lt;span` and the `{{value}}` placeholder would never
 * resolve.
 */
function renderCellContent(
  cell: TableCellData,
  block: TableBlock,
  context: RenderContext,
): string {
  const raw = cell.content ?? "";
  if (block.cellFormat !== "html") {
    return escapeHtml(convertMergeTagsToValues(raw));
  }
  // A blank cell gets a non-breaking space so it keeps its row height.
  return isBlankRichText(raw)
    ? "&nbsp;"
    : renderRichTextHtml(raw, context, {
        lineHeight: PARAGRAPH_LINE_HEIGHT,
        fontSizePx: block.fontSize,
      });
}

function renderFontFamilyAttr(
  fontFamily: string | undefined,
  context: RenderContext,
): string {
  if (!fontFamily) {
    return "";
  }

  const resolved = context.resolveFontFamily(fontFamily);

  return ` font-family="${escapeFontFamily(resolved)}"`;
}
