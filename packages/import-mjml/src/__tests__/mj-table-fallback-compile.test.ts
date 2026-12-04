import { load } from "cheerio";
import mjml2html from "mjml";
import { describe, expect, it } from "vitest";
import { renderToMjml } from "@templatical/renderer";
import type { HtmlBlock, SectionBlock } from "@templatical/types";
import { convertMjmlTemplate } from "../converter";

/**
 * An `mj-table` whose cells hold an image is kept as an html block. The
 * block's markup is emitted inside an `mj-text`, which MJML leaves as
 * written, so only compiling the exported template shows whether the email
 * still has a table around the cells.
 */
describe("mj-table html fallback compiled with mjml@5", () => {
  const source =
    "<mjml><mj-body><mj-section><mj-column>" +
    '<mj-table><tr><td><img src="https://cdn.test/a.png" alt="A" width="40"></td><td>Feature text</td></tr>' +
    "<tr><td>B1</td><td>B2</td></tr></mj-table>" +
    "</mj-column></mj-section></mj-body></mjml>";

  it("keeps the image and each cell's text in their own cells of a table", async () => {
    const { content, report } = convertMjmlTemplate(source);
    const section = content.blocks[0] as SectionBlock;
    const block = section.children[0][0] as HtmlBlock;
    expect(block.type).toBe("html");
    expect(report.entries.filter((e) => e.sourceTag === "mj-table")).toEqual([
      {
        sourceTag: "mj-table",
        templaticalBlockType: "html",
        status: "html-fallback",
        note: "A table cell holds an image or a nested table, which a table cell cannot hold; the original markup is preserved.",
      },
    ]);

    const { html, errors } = await mjml2html(await renderToMjml(content), {
      validationLevel: "soft",
    });
    expect(errors).toEqual([]);
    expect(html).not.toContain("<mj-table");

    const $ = load(html);
    const $img = $('img[src="https://cdn.test/a.png"]');
    expect($img.length).toBe(1);
    const $imgCell = $img.parent();
    expect($imgCell.prop("tagName")).toBe("TD");
    const $row = $imgCell.parent();
    expect($row.prop("tagName")).toBe("TR");
    const $table = $row.closest("table");
    expect($table.attr("style")).toBe(
      "color:#000000;font-family:Ubuntu, Helvetica, Arial, sans-serif;font-size:13px;line-height:22px;table-layout:auto;width:100%;border:none;",
    );
    expect(
      $table
        .find("tr")
        .toArray()
        .map((tr) =>
          $(tr)
            .children("td")
            .toArray()
            .map((td) => $(td).text().trim()),
        ),
    ).toEqual([
      ["", "Feature text"],
      ["B1", "B2"],
    ]);
  });
});
