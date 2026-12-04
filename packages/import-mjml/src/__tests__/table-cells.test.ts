import { describe, expect, it } from "vitest";
import { normalizeCellHtml } from "../table-cells";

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

  it("removes an image like any other unsupported element and reports it lossy", () => {
    expect(
      normalizeCellHtml('<p>a<img src="https://x.test/i.png"></p>'),
    ).toEqual({ html: "<p>a</p>", lossy: true });
  });
});
