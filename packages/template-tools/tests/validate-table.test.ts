import { describe, expect, it } from "vitest";
import {
  createDefaultTemplateContent,
  createTableBlock,
  type TableBlock,
} from "@templatical/types";
import { validateTemplate } from "../src/validate";

function templateWithTable(table: TableBlock) {
  const content = createDefaultTemplateContent();
  content.blocks = [table];
  return content;
}

describe("table cell spans and cellFormat", () => {
  it("accepts a table cell with colspan 2 and rowspan 3", () => {
    const table = createTableBlock({
      rows: [
        {
          id: "r1",
          cells: [{ id: "c1", content: "Wide", colspan: 2, rowspan: 3 }],
        },
      ],
    });
    expect(validateTemplate(templateWithTable(table))).toEqual({
      valid: true,
      errors: [],
    });
  });

  it("rejects colspan 0", () => {
    const table = createTableBlock({
      rows: [{ id: "r1", cells: [{ id: "c1", content: "Cell", colspan: 0 }] }],
    });
    const result = validateTemplate(templateWithTable(table));
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([
      "blocks[0] (table)/rows/0/cells/0/colspan must be >= 1",
    ]);
  });

  it("rejects a fractional rowspan", () => {
    const table = createTableBlock({
      rows: [
        { id: "r1", cells: [{ id: "c1", content: "Cell", rowspan: 1.5 }] },
      ],
    });
    const result = validateTemplate(templateWithTable(table));
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([
      "blocks[0] (table)/rows/0/cells/0/rowspan must be integer",
    ]);
  });

  it('accepts cellFormat "html"', () => {
    const table = createTableBlock({ cellFormat: "html" });
    expect(validateTemplate(templateWithTable(table))).toEqual({
      valid: true,
      errors: [],
    });
  });

  it('rejects cellFormat "markdown"', () => {
    const table = createTableBlock();
    const result = validateTemplate(
      templateWithTable({
        ...table,
        cellFormat: "markdown",
      } as unknown as TableBlock),
    );
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([
      "blocks[0] (table)/cellFormat must be equal to constant",
    ]);
  });
});
