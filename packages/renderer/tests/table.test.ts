import { describe, expect, it } from 'vitest';
import {
  buildTableGrid,
  createTableBlock,
  RICH_TEXT_SPACING,
} from '@templatical/types';
import type { TableRowData } from '@templatical/types';
import { renderBlock, RenderContext } from '../src';

const ctx = new RenderContext(600, [], 'Arial, sans-serif', true);

function makeRows(data: string[][]): TableRowData[] {
  return data.map((cells, ri) => ({
    id: `row-${ri}`,
    cells: cells.map((content, ci) => ({
      id: `cell-${ri}-${ci}`,
      content,
    })),
  }));
}

describe('renderTable', () => {
  it('renders a table with rows and cells', () => {
    const block = createTableBlock({
      rows: makeRows([
        ['Name', 'Age'],
        ['Alice', '30'],
      ]),
      hasHeaderRow: false,
    });
    const result = renderBlock(block, ctx);
    expect(result).toContain('<table');
    expect(result).toContain('<tr>');
    expect(result).toContain('Alice');
    expect(result).toContain('30');
  });

  it('returns empty for empty rows', () => {
    const block = createTableBlock({ rows: [] });
    const result = renderBlock(block, ctx);
    expect(result).toBe('');
  });

  it('renders header row with th tags', () => {
    const block = createTableBlock({
      rows: makeRows([
        ['Header1', 'Header2'],
        ['Data1', 'Data2'],
      ]),
      hasHeaderRow: true,
    });
    const result = renderBlock(block, ctx);
    expect(result).toContain('<th');
    expect(result).toContain('Header1');
    expect(result).toContain('Header2');
  });

  it('applies header background color', () => {
    const block = createTableBlock({
      rows: makeRows([
        ['H1', 'H2'],
        ['D1', 'D2'],
      ]),
      hasHeaderRow: true,
      headerBackgroundColor: '#eeeeee',
    });
    const result = renderBlock(block, ctx);
    expect(result).toContain('background-color: #eeeeee');
  });

  it('renders non-header rows with td tags', () => {
    const block = createTableBlock({
      rows: makeRows([
        ['H1'],
        ['D1'],
      ]),
      hasHeaderRow: true,
    });
    const result = renderBlock(block, ctx);
    expect(result).toContain('<td');
    expect(result).toContain('D1');
  });

  it('applies border styling from block properties', () => {
    const block = createTableBlock({
      rows: makeRows([['A']]),
      hasHeaderRow: false,
      borderColor: '#ff0000',
      borderWidth: 2,
    });
    const result = renderBlock(block, ctx);
    expect(result).toContain('border: 2px solid #ff0000');
  });

  it('strips CSS property separators from borderColor to prevent injection', () => {
    const block = createTableBlock({
      rows: makeRows([['A']]),
      hasHeaderRow: false,
      borderColor: "red; background: url('http://attacker.example/log')",
      borderWidth: 1,
    });
    const result = renderBlock(block, ctx);
    // The injected `;` must not survive — without it the rest of the
    // attacker payload becomes a malformed CSS value that browsers reject.
    expect(result).not.toContain('; background');
    expect(result).not.toContain('red;');
  });

  it('strips CSS property separators from headerBackgroundColor to prevent injection', () => {
    const block = createTableBlock({
      rows: makeRows([
        ['H'],
        ['D'],
      ]),
      hasHeaderRow: true,
      headerBackgroundColor: '#eee; visibility: hidden',
    });
    const result = renderBlock(block, ctx);
    expect(result).not.toContain('; visibility');
    expect(result).not.toContain('#eee;');
  });

  it('applies cell padding from block properties', () => {
    const block = createTableBlock({
      rows: makeRows([['A']]),
      hasHeaderRow: false,
      cellPadding: 12,
    });
    const result = renderBlock(block, ctx);
    expect(result).toContain('padding: 12px');
  });

  it('converts merge tags in cell content and the tag survives escaping', () => {
    const block = createTableBlock({
      rows: makeRows([
        ['Hi <span data-merge-tag="{{name}}">Name</span>'],
      ]),
      hasHeaderRow: false,
    });
    const result = renderBlock(block, ctx);
    // Merge-tag spans are resolved before escaping, and `{`/`}` are not
    // escaped, so the `{{name}}` placeholder passes through intact.
    expect(result).toContain('Hi {{name}}');
    expect(result).not.toContain('data-merge-tag');
    expect(result).not.toContain('&lt;span');
  });

  it('returns empty for hidden block', () => {
    const block = createTableBlock({
      visibility: { desktop: false, mobile: false },
    });
    const result = renderBlock(block, ctx);
    expect(result).toBe('');
  });

  it('sets font-size and color from block properties', () => {
    const block = createTableBlock({
      rows: makeRows([['X']]),
      hasHeaderRow: false,
      fontSize: 18,
      color: '#111111',
    });
    const result = renderBlock(block, ctx);
    expect(result).toContain('font-size="18px"');
    expect(result).toContain('color="#111111"');
  });

  describe('edge cases', () => {
    it('escapes HTML special characters in cell content', () => {
      const block = createTableBlock({
        rows: makeRows([['Price: $10 & <free>']]),
        hasHeaderRow: false,
      });
      const result = renderBlock(block, ctx);
      expect(result).toContain('<table');
      // Cells are plain text (like menu/button), so HTML special characters
      // are entity-escaped — a cell of "<b>x</b>" must render as literal
      // characters in the email, matching how the editor shows it on canvas.
      expect(result).toContain('Price: $10 &amp; &lt;free&gt;');
      expect(result).not.toContain('Price: $10 & <free>');
    });

    it('escapes HTML tags in cell content so they render as text, not markup', () => {
      const block = createTableBlock({
        rows: makeRows([['<b>Weight</b>']]),
        hasHeaderRow: false,
      });
      const result = renderBlock(block, ctx);
      expect(result).toContain('&lt;b&gt;Weight&lt;/b&gt;');
      expect(result).not.toContain('<b>Weight</b>');
    });

    it('renders single-cell table', () => {
      const block = createTableBlock({
        rows: makeRows([['Only cell']]),
        hasHeaderRow: false,
      });
      const result = renderBlock(block, ctx);
      expect(result).toContain('<td');
      expect(result).toContain('Only cell');
    });

    it('renders header row even with single row', () => {
      const block = createTableBlock({
        rows: makeRows([['Header']]),
        hasHeaderRow: true,
      });
      const result = renderBlock(block, ctx);
      expect(result).toContain('<th');
    });

    it('borderWidth zero produces no visible border', () => {
      const block = createTableBlock({
        rows: makeRows([['A']]),
        hasHeaderRow: false,
        borderWidth: 0,
      });
      const result = renderBlock(block, ctx);
      expect(result).toContain('border: 0px solid');
    });
  });

  describe('rich cells and spans', () => {
    function htmlTable(rows: TableRowData[], hasHeaderRow = false) {
      return createTableBlock({ rows, hasHeaderRow, cellFormat: 'html' });
    }

    /** Every cell open tag in document order. */
    function cellTags(result: string): string[] {
      return result.match(/<t[dh]\b[^>]*>/g) ?? [];
    }

    it('escapes a legacy cell as plain text', () => {
      const block = createTableBlock({
        rows: makeRows([['Tom & Jerry']]),
        hasHeaderRow: false,
      });
      expect(renderBlock(block, ctx)).toContain('>Tom &amp; Jerry</td>');
    });

    it('keeps the markup of an HTML cell', () => {
      const block = htmlTable(makeRows([['<p><strong>Pro</strong></p>']]));
      expect(renderBlock(block, ctx)).toMatch(
        /<td[^>]*><p[^>]*><strong>Pro<\/strong><\/p><\/td>/,
      );
    });

    it('resolves merge tags in an HTML cell', () => {
      const block = htmlTable(
        makeRows([['<p>Hi <span data-merge-tag="{{name}}">Name</span></p>']]),
      );
      const result = renderBlock(block, ctx);
      expect(result).toContain('Hi {{name}}');
      expect(result).not.toContain('data-merge-tag');
    });

    it('emits colspan only when it is greater than 1', () => {
      const rows = makeRows([['<p>Wide</p>'], ['<p>A</p>', '<p>B</p>']]);
      rows[0].cells[0].colspan = 2;
      rows[1].cells[0].colspan = 1;
      const tags = cellTags(renderBlock(htmlTable(rows), ctx));
      expect(tags).toHaveLength(3);
      expect(tags[0]).toMatch(/^<td colspan="2" style="/);
      expect(tags[1]).toMatch(/^<td style="/);
      expect(tags[2]).toMatch(/^<td style="/);
    });

    it('renders a blank HTML cell as a non-breaking space', () => {
      const block = htmlTable(makeRows([['<p></p>']]));
      expect(renderBlock(block, ctx)).toContain('>&nbsp;</td>');
    });

    it('puts the rich-text classes on an HTML table', () => {
      const block = htmlTable(makeRows([['<p>A</p>']]));
      expect(renderBlock(block, ctx)).toContain(
        `css-class="tpl-rich-text tpl-rich-text-${RICH_TEXT_SPACING.paragraphGap}"`,
      );
    });

    it('leaves the rich-text classes off a legacy table', () => {
      const block = createTableBlock({
        rows: makeRows([['A']]),
        hasHeaderRow: false,
      });
      const result = renderBlock(block, ctx);
      expect(result).not.toContain('tpl-rich-text');
      expect(result).not.toContain('css-class');
    });

    it('renders the clamped spans buildTableGrid reports', () => {
      // a: stored colspan 0 counts as 1.
      // b: rowspan 2 takes column 2 of rows 0 and 1.
      // c: asks for colspan 3 and rowspan 5. Column 2 of row 1 is taken by b,
      //    so colspan stops at 2; only 2 rows remain, so rowspan is 2.
      // e: lands in column 2 of row 2, right of c, and its rowspan 4 is
      //    clamped to the 1 row left.
      const rows = makeRows([
        ['<p>a</p>', '<p>x</p>', '<p>b</p>'],
        ['<p>c</p>'],
        ['<p>e</p>'],
      ]);
      rows[0].cells[0].colspan = 0;
      rows[0].cells[2].rowspan = 2;
      rows[1].cells[0].colspan = 3;
      rows[1].cells[0].rowspan = 5;
      rows[2].cells[0].rowspan = 4;
      const block = htmlTable(rows);
      expect(
        buildTableGrid(block).cells.map((c) => [c.colspan, c.rowspan]),
      ).toEqual([
        [1, 1],
        [1, 1],
        [1, 2],
        [2, 2],
        [1, 1],
      ]);
      const tags = cellTags(renderBlock(block, ctx));
      expect(tags).toHaveLength(5);
      expect(tags[0]).toMatch(/^<td style="/);
      expect(tags[1]).toMatch(/^<td style="/);
      expect(tags[2]).toMatch(/^<td rowspan="2" style="/);
      expect(tags[3]).toMatch(/^<td colspan="2" rowspan="2" style="/);
      expect(tags[4]).toMatch(/^<td style="/);
    });

    it('skips a cell placed past the 1000-column bound', () => {
      const rows = makeRows([['<p>wide</p>', '<p>lost</p>']]);
      rows[0].cells[0].colspan = 1000;
      const block = htmlTable(rows);
      expect(buildTableGrid(block).cells[1].colspan).toBe(0);
      const result = renderBlock(block, ctx);
      expect(cellTags(result)).toHaveLength(1);
      expect(cellTags(result)[0]).toMatch(/^<td colspan="1000" style="/);
      expect(result).not.toContain('lost');
    });

    it('carries rowspan on a header cell', () => {
      const rows = makeRows([
        ['<p>H1</p>', '<p>H2</p>'],
        ['<p>D2</p>'],
      ]);
      rows[0].cells[0].rowspan = 2;
      const result = renderBlock(htmlTable(rows, true), ctx);
      expect(result).toContain('<th rowspan="2" style="');
      const tags = cellTags(result);
      expect(tags).toHaveLength(3);
      expect(tags[1]).toMatch(/^<th style="/);
      expect(tags[2]).toMatch(/^<td style="/);
    });

    it('groups cells into one <tr> per grid row', () => {
      const rows = makeRows([['<p>A</p>', '<p>B</p>'], ['<p>C</p>']]);
      rows[0].cells[0].rowspan = 2;
      const result = renderBlock(htmlTable(rows), ctx);
      expect(result.match(/<tr>/g)).toHaveLength(2);
      expect(result).toMatch(
        /<tr><td rowspan="2"[^>]*><p[^>]*>A<\/p><\/td><td[^>]*><p[^>]*>B<\/p><\/td><\/tr><tr><td[^>]*><p[^>]*>C<\/p><\/td><\/tr>/,
      );
    });
  });
});
