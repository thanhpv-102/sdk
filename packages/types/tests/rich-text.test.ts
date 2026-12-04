import { describe, expect, it } from "vitest";
import {
  fillEmptyParagraphs,
  isBlankRichText,
  plainTextToRichText,
} from "../src";
import { expectLinear } from "./helpers/expectLinear";

describe("isBlankRichText", () => {
  it("is true for cleared text, as TipTap stores it", () => {
    expect(isBlankRichText("<p></p>")).toBe(true);
    expect(isBlankRichText('<p style="text-align: left;"></p>')).toBe(true);
    expect(isBlankRichText("<p></p><p></p>")).toBe(true);
    expect(isBlankRichText("  <p> </p>\n")).toBe(true);
    expect(isBlankRichText("")).toBe(true);
  });

  it("is false once anything but paragraph tags is present", () => {
    expect(isBlankRichText("<p>Hi</p>")).toBe(false);
    expect(isBlankRichText("<p></p><p>Hi</p>")).toBe(false);
    expect(isBlankRichText("<p><br></p>")).toBe(false);
    expect(isBlankRichText("<ul><li><p></p></li></ul>")).toBe(false);
    expect(
      isBlankRichText('<p><span data-merge-tag="{{name}}">Name</span></p>'),
    ).toBe(false);
  });

  it("stays linear on an unclosed run of paragraph opens", () => {
    expect(isBlankRichText("<p".repeat(50_000))).toBe(false);
    expectLinear((n) => {
      const hostile = "<p".repeat(n);
      return () => isBlankRichText(hostile);
    }, 2_000);
  });
});

describe("fillEmptyParagraphs", () => {
  it("fills a blank line between paragraphs", () => {
    expect(fillEmptyParagraphs("<p>First</p><p></p><p>Second</p>")).toBe(
      "<p>First</p><p>&nbsp;</p><p>Second</p>",
    );
  });

  it("keeps the empty paragraph's attributes", () => {
    expect(
      fillEmptyParagraphs(
        '<p style="text-align: left;">A</p><p style="text-align: left;"></p><p style="text-align: left;">B</p>',
      ),
    ).toBe(
      '<p style="text-align: left;">A</p><p style="text-align: left;">&nbsp;</p><p style="text-align: left;">B</p>',
    );
  });

  it("fills every blank line in a run, and leading and trailing ones", () => {
    expect(fillEmptyParagraphs("<p></p><p>A</p><p></p><p></p><p>B</p><p></p>")).toBe(
      "<p>&nbsp;</p><p>A</p><p>&nbsp;</p><p>&nbsp;</p><p>B</p><p>&nbsp;</p>",
    );
  });

  it("fills an empty paragraph inside a list item", () => {
    expect(
      fillEmptyParagraphs("<p>A</p><ul><li><p></p></li><li><p>B</p></li></ul>"),
    ).toBe("<p>A</p><ul><li><p>&nbsp;</p></li><li><p>B</p></li></ul>");
  });

  it("treats a whitespace-only paragraph as empty", () => {
    expect(fillEmptyParagraphs("<p>A</p><p> \n</p>")).toBe(
      "<p>A</p><p>&nbsp;</p>",
    );
  });

  it("returns blank text unchanged, since the renderer drops it", () => {
    expect(fillEmptyParagraphs("<p></p>")).toBe("<p></p>");
    expect(fillEmptyParagraphs("<p></p><p></p>")).toBe("<p></p><p></p>");
    expect(fillEmptyParagraphs("")).toBe("");
  });

  it("leaves paragraphs with content, hard breaks and other tags alone", () => {
    const html = "<p>A</p><p><br></p><pre></pre><p><strong></strong></p>";
    expect(fillEmptyParagraphs(html)).toBe(html);
  });

  it("is idempotent", () => {
    const once = fillEmptyParagraphs("<p>A</p><p></p><p>B</p>");
    expect(fillEmptyParagraphs(once)).toBe(once);
  });
});

describe("plainTextToRichText", () => {
  it("escapes markup characters and wraps the text in a paragraph", () => {
    expect(plainTextToRichText("Tom & Jerry")).toBe("<p>Tom &amp; Jerry</p>");
    expect(plainTextToRichText("a > b")).toBe("<p>a &gt; b</p>");
  });

  it("turns newlines into hard breaks", () => {
    expect(plainTextToRichText("a < b\nc")).toBe("<p>a &lt; b<br>c</p>");
    expect(plainTextToRichText("a\r\nb")).toBe("<p>a<br>b</p>");
  });

  it("passes merge-tag tokens through as text", () => {
    expect(plainTextToRichText("{{ first_name }}")).toBe(
      "<p>{{ first_name }}</p>",
    );
  });

  it("gives empty text an empty paragraph", () => {
    expect(plainTextToRichText("")).toBe("<p></p>");
  });
});
