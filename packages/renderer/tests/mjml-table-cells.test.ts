import { describe, expect, it } from "vitest";
import mjml2html from "mjml";
import {
  createDefaultTemplateContent,
  createTableBlock,
  RICH_TEXT_SPACING,
} from "@templatical/types";
import type { TableBlock, TemplateContent } from "@templatical/types";
import { renderToMjml } from "../src";

/**
 * Rich table cells hold `<p>` elements, and MJML's skeleton gives every `<p>`
 * a 13px top and bottom margin. These tests compile through the real MJML
 * compiler to prove the rich-text rules reach the cell paragraphs as inline
 * styles (juice), and that MJML keeps the span attributes on the cells.
 */

async function compile(block: TableBlock): Promise<string> {
  const content: TemplateContent = createDefaultTemplateContent();
  content.blocks = [block];
  const result = await mjml2html(await renderToMjml(content));
  expect(result.errors).toEqual([]);
  return result.html;
}

function richTable(): TableBlock {
  return createTableBlock({
    cellFormat: "html",
    hasHeaderRow: false,
    rows: [
      {
        id: "r0",
        cells: [{ id: "c0", content: "<p>Wide</p>", colspan: 2 }],
      },
      {
        id: "r1",
        cells: [
          { id: "c1", content: "<p>First.</p><p>Last.</p>" },
          { id: "c2", content: "<p>Only.</p>" },
        ],
      },
    ],
  });
}

/** The `<p>` open tags inside the email's data table. */
function cellParagraphTags(html: string): string[] {
  const table = html.match(
    /<table style="width: 100%; border-collapse: collapse;">[\s\S]*?<\/table>/,
  );
  expect(table).not.toBeNull();
  return table![0].match(/<p\b[^>]*>/g) ?? [];
}

describe("rich table cells in the compiled email", () => {
  it("keeps colspan on the cell", async () => {
    const html = await compile(richTable());

    expect(html).toMatch(/<td colspan="2" style="[^"]*">/);
  });

  it("keeps rowspan on the cell", async () => {
    const html = await compile(
      createTableBlock({
        cellFormat: "html",
        hasHeaderRow: false,
        rows: [
          {
            id: "r0",
            cells: [
              { id: "tall", content: "<p>Tall</p>", rowspan: 2 },
              { id: "a", content: "<p>A</p>" },
            ],
          },
          { id: "r1", cells: [{ id: "b", content: "<p>B</p>" }] },
        ],
      }),
    );

    expect(html).toMatch(/<td rowspan="2" style="[^"]*">/);
    expect(html.match(/rowspan="/g)).toHaveLength(1);
  });

  it("zeroes the top margin of a cell's single paragraph", async () => {
    const tags = cellParagraphTags(await compile(richTable()));

    // tags[0] is "Wide", the only paragraph of its cell. The `margin`
    // shorthand starts with a zero top margin, replacing the skeleton's 13px.
    expect(tags[0]).toMatch(
      new RegExp(
        `^<p style="margin: 0 0 ${RICH_TEXT_SPACING.paragraphGap}px; margin-bottom: 0;`,
      ),
    );
    expect(tags[0]).not.toContain("margin-top");
    expect(tags[0]).not.toContain("13px");
  });

  it("inlines the paragraph gap and zeroes the last paragraph's margin", async () => {
    const tags = cellParagraphTags(await compile(richTable()));

    expect(tags).toHaveLength(4);
    // "First." keeps the gap below it; "Last." and each single paragraph end
    // their cell, so their bottom margin is zero.
    expect(tags[1]).toContain(
      `margin: 0 0 ${RICH_TEXT_SPACING.paragraphGap}px`,
    );
    expect(tags[1]).not.toContain("margin-bottom: 0");
    expect(tags[2]).toContain("margin-bottom: 0");
    expect(tags[0]).toContain("margin-bottom: 0");
    expect(tags[3]).toContain("margin-bottom: 0");
  });
});
