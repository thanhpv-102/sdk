import { describe, expect, it } from "vitest";
import type { TableBlock, TableCellData } from "../src";
import { convertLegacyTableCells, createTableBlock, sourceHash } from "../src";

function legacyTable(): TableBlock {
  return createTableBlock({
    id: "t1",
    rows: [
      {
        id: "r1",
        cells: [
          { id: "c1", content: "Hello" },
          { id: "c2", content: "Tom & Jerry\nfriends" },
        ],
      },
      { id: "r2", cells: [{ id: "c3", content: "{{ first_name }}" }] },
    ],
    l10n: {
      de: {
        text: {
          "rows.r1.cells.c1.content": {
            value: "Hallo",
            sourceHash: sourceHash("Hello"),
          },
          "rows.r1.cells.c2.content": {
            value: "Tom & Jerry\nFreunde",
            sourceHash: sourceHash("Old"),
          },
        },
        set: { "styles.padding.top": 4 },
        hidden: true,
      },
    },
  });
}

describe("convertLegacyTableCells", () => {
  it("converts every cell to paragraph rich text and sets the html format", () => {
    const result = convertLegacyTableCells(legacyTable());

    expect(result.cellFormat).toBe("html");
    expect(result.rows).toEqual([
      {
        id: "r1",
        cells: [
          { id: "c1", content: "<p>Hello</p>" },
          { id: "c2", content: "<p>Tom &amp; Jerry<br>friends</p>" },
        ],
      },
      { id: "r2", cells: [{ id: "c3", content: "<p>{{ first_name }}</p>" }] },
    ]);
  });

  it("keeps an up-to-date translation up to date with the converted source", () => {
    const result = convertLegacyTableCells(legacyTable());

    expect(result.l10n?.de.text?.["rows.r1.cells.c1.content"]).toEqual({
      value: "<p>Hallo</p>",
      sourceHash: sourceHash("<p>Hello</p>"),
    });
  });

  it("keeps a stale translation stale", () => {
    const result = convertLegacyTableCells(legacyTable());

    expect(result.l10n?.de.text?.["rows.r1.cells.c2.content"]).toEqual({
      value: "<p>Tom &amp; Jerry<br>Freunde</p>",
      sourceHash: sourceHash("Old"),
    });
  });

  it("carries the layer's set and hidden entries over unchanged", () => {
    const result = convertLegacyTableCells(legacyTable());

    expect(result.l10n?.de.set).toEqual({ "styles.padding.top": 4 });
    expect(result.l10n?.de.hidden).toBe(true);
  });

  it("copies text keys that are not cell content unchanged", () => {
    const block = legacyTable();
    const other = { value: "x < y", sourceHash: sourceHash("a < b") };
    block.l10n!.de.text!["rows.r1.cells.c1.note"] = other;

    const result = convertLegacyTableCells(block);

    expect(result.l10n?.de.text?.["rows.r1.cells.c1.note"]).toEqual(other);
  });

  it("converts an entry whose base cell is gone and leaves its hash alone", () => {
    const block = legacyTable();
    block.l10n!.de.text!["rows.gone.cells.c9.content"] = {
      value: "Weg",
      sourceHash: sourceHash("Gone"),
    };

    const result = convertLegacyTableCells(block);

    expect(result.l10n?.de.text?.["rows.gone.cells.c9.content"]).toEqual({
      value: "<p>Weg</p>",
      sourceHash: sourceHash("Gone"),
    });
  });

  it("reads missing stored content as empty text", () => {
    const block = createTableBlock({
      rows: [
        {
          id: "r1",
          cells: [
            { id: "c1", content: null } as unknown as TableCellData,
            { id: "c2" } as unknown as TableCellData,
          ],
        },
      ],
      l10n: {
        fr: {
          text: {
            "rows.r1.cells.c1.content": {
              value: "Vide",
              sourceHash: sourceHash(""),
            },
          },
        },
      },
    });

    const result = convertLegacyTableCells(block);

    expect(result.rows[0].cells.map((cell) => cell.content)).toEqual([
      "<p></p>",
      "<p></p>",
    ]);
    expect(result.l10n?.fr.text?.["rows.r1.cells.c1.content"]).toEqual({
      value: "<p>Vide</p>",
      sourceHash: sourceHash("<p></p>"),
    });
  });

  it("does not mutate the block", () => {
    const block = legacyTable();
    const before = structuredClone(block);

    const result = convertLegacyTableCells(block);

    expect(block).toEqual(before);
    expect(result.rows).not.toBe(block.rows);
    expect(result.rows[0]).not.toBe(block.rows[0]);
    expect(result.l10n).not.toBe(block.l10n);
  });

  it("returns no l10n for a block without one", () => {
    const block = createTableBlock({
      rows: [{ id: "r1", cells: [{ id: "c1", content: "A" }] }],
    });

    const result = convertLegacyTableCells(block);

    expect("l10n" in result).toBe(false);
    expect(result.rows[0].cells[0].content).toBe("<p>A</p>");
  });

  it("returns an html table's fields unchanged", () => {
    const block = legacyTable();
    block.cellFormat = "html";

    const result = convertLegacyTableCells(block);

    expect(result.rows).toBe(block.rows);
    expect(result.cellFormat).toBe("html");
    expect(result.l10n).toBe(block.l10n);
    expect(result.rows[0].cells[0].content).toBe("Hello");
  });

  it("keeps cell spans", () => {
    const block = createTableBlock({
      rows: [
        { id: "r1", cells: [{ id: "c1", content: "A", colspan: 2, rowspan: 1 }] },
      ],
    });

    expect(convertLegacyTableCells(block).rows[0].cells[0]).toEqual({
      id: "c1",
      content: "<p>A</p>",
      colspan: 2,
      rowspan: 1,
    });
  });
});
