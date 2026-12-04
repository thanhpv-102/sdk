import { load } from "cheerio";
import { describe, expect, it } from "vitest";
import {
  DROPPED_IMAGE_NOTE,
  LOSSY_CELL_NOTE,
  normalizeCellHtml,
  readTableCell,
  tableCellNotes,
} from "../table-cells";

describe("normalizeCellHtml", () => {
  it("keeps supported marks, links and lists as written", () => {
    const html =
      '<p><strong>a</strong> <em>b</em> <u>c</u> <s>d</s> x<sub>2</sub> y<sup>3</sup><br><a target="_blank" rel="noopener" href="https://x.test">l</a></p><ul><li><p>one</p></li></ul>';

    expect(normalizeCellHtml(html)).toEqual({ html, lossy: false });
  });

  it("drops other attributes and style declarations without reporting loss", () => {
    expect(
      normalizeCellHtml(
        '<p class="x" style="margin: 0; text-align: right;"><span style="color: red; mso-ansi-language: EN" data-x="1">a</span><a href="/" class="btn">b</a></p>',
      ),
    ).toEqual({
      html: '<p style="text-align: right;"><span style="color: red">a</span><a href="/">b</a></p>',
      lossy: false,
    });
  });

  it("unwraps a span with no kept style and a link with no href", () => {
    expect(
      normalizeCellHtml('<p><span class="x">a</span><a name="top">b</a></p>'),
    ).toEqual({ html: "<p>ab</p>", lossy: true });
  });

  it("unwraps a <font> and an <li> outside a list", () => {
    expect(
      normalizeCellHtml('<p><font color="#ff0000">a</font></p><li>b</li>'),
    ).toEqual({ html: "<p>a</p><p>b</p>", lossy: true });
  });

  it("collapses a built-in font's stack to its name", () => {
    expect(
      normalizeCellHtml(
        '<p><span style="font-family: Georgia, serif; font-size: 18px">a</span></p>',
      ),
    ).toEqual({
      html: '<p><span style="font-family: Georgia; font-size: 18px">a</span></p>',
      lossy: false,
    });
  });

  it("wraps inline runs in paragraphs, split at an unwrapped block", () => {
    expect(normalizeCellHtml("a <b>b</b><div>c</div>d")).toEqual({
      html: "<p>a <b>b</b></p><p>c</p><p>d</p>",
      lossy: true,
    });
  });

  it("keeps escaped text escaped", () => {
    expect(normalizeCellHtml("<p>&amp; &lt; &gt; {{name}}</p>")).toEqual({
      html: "<p>&amp; &lt; &gt; {{name}}</p>",
      lossy: false,
    });
  });

  it("unwraps a link with an unsafe href, keeping its text", () => {
    expect(normalizeCellHtml('<a href="javascript:alert(1)">x</a>')).toEqual({
      html: "<p>x</p>",
      lossy: true,
    });
  });

  it("keeps only a safe link's href, dropping an event handler", () => {
    expect(
      normalizeCellHtml('<a href="https://x.test" onclick="evil()">x</a>'),
    ).toEqual({ html: '<p><a href="https://x.test">x</a></p>', lossy: false });
  });

  it("drops comments without reporting loss", () => {
    expect(normalizeCellHtml("<!-- note --><p>a<!-- x --></p>")).toEqual({
      html: "<p>a</p>",
      lossy: false,
    });
  });

  it("empties a blank paragraph beside other paragraphs, keeping its alignment", () => {
    expect(
      normalizeCellHtml(
        '<p>a</p><p>&nbsp;</p><p style="text-align: center;"> &nbsp; </p>',
      ),
    ).toEqual({
      html: '<p>a</p><p></p><p style="text-align: center;"></p>',
      lossy: false,
    });
  });

  it("removes an image and reports it apart from unwrapped markup", () => {
    expect(
      normalizeCellHtml('<p>a<img src="https://x.test/i.png"></p>'),
    ).toEqual({ html: "<p>a</p>", lossy: false, droppedImage: true });
  });
});

describe("readTableCell", () => {
  function cellOf(html: string) {
    const $ = load(`<table><tr>${html}</tr></table>`);
    return { $, el: $("td, th").first()[0] };
  }

  it("reads the spans greater than 1 and the normalized content", () => {
    const { $, el } = cellOf(
      '<td colspan="2" rowspan="3">Hi <b>there</b></td>',
    );
    const read = readTableCell($, el);

    expect(read.cell.content).toBe("<p>Hi <b>there</b></p>");
    expect(read.cell.colspan).toBe(2);
    expect(read.cell.rowspan).toBe(3);
    expect(read.cell.id).toMatch(/\S/);
    expect(read.lossy).toBe(false);
  });

  it("leaves out a span of 1 or one that doesn't parse", () => {
    const { $, el } = cellOf('<td colspan="1" rowspan="x">a</td>');
    const { cell } = readTableCell($, el);

    expect(Object.keys(cell).sort()).toEqual(["content", "id"]);
  });

  it("reads a blank cell as an empty paragraph", () => {
    const { $, el } = cellOf("<td> &nbsp; </td>");

    expect(readTableCell($, el)).toMatchObject({
      cell: { content: "<p></p>" },
      lossy: false,
    });
  });

  it("passes a cell's losses through", () => {
    const { $, el } = cellOf("<td><small>a</small></td>");

    expect(readTableCell($, el)).toMatchObject({
      cell: { content: "<p>a</p>" },
      lossy: true,
    });
  });
});

describe("tableCellNotes", () => {
  it("names each loss, the dropped image first", () => {
    expect(tableCellNotes({ unwrapped: true, droppedImage: true })).toEqual([
      DROPPED_IMAGE_NOTE,
      LOSSY_CELL_NOTE,
    ]);
    expect(tableCellNotes({ unwrapped: false, droppedImage: false })).toEqual(
      [],
    );
  });
});
