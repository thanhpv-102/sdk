import type { Locator, Page } from "@playwright/test";
import { test, expect } from "../fixtures/editor.fixture";
import {
  SELECTORS,
  blockByType,
  tableBar,
  tableCell,
} from "../helpers/selectors";

/** `editor.toMjml()` via the playground's window hook. */
async function getMjml(page: Page): Promise<string> {
  await page.waitForFunction(
    () =>
      typeof (window as { __tplPlaygroundGetMjml?: () => Promise<string> })
        .__tplPlaygroundGetMjml === "function",
  );
  return page.evaluate(() =>
    (window as { __tplPlaygroundGetMjml?: () => Promise<string> })
      .__tplPlaygroundGetMjml!(),
  );
}

/**
 * Collapse the caret to the end of the cell's editable, programmatically.
 * The two clicks that open the cell editor already form a double-click chain,
 * so a third click (or a native End) would arm Chromium's triple-click
 * selection — see `EditorPage.focusTextEditableAtEnd`.
 */
async function placeCaretAtEnd(editable: Locator): Promise<void> {
  await editable.evaluate((el) => {
    (el as HTMLElement).focus();
    const doc = el.ownerDocument;
    const range = doc.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const root = el.getRootNode() as (Document | ShadowRoot) & {
      getSelection?: () => Selection | null;
    };
    const selection =
      typeof root.getSelection === "function"
        ? root.getSelection()
        : doc.defaultView?.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
  await expect(editable).toBeFocused();
}

test.describe("Table cells: merge, split and rich text", () => {
  test.beforeEach(async ({ scenePage, editorPage }) => {
    // The merge-tags scene configures the `{{` autocomplete tags.
    await scenePage.goto("merge-tags");
    await editorPage.waitForReady();
    await editorPage.dismissOverlays();
    await editorPage.closeCodeDrawer();
  });

  test("merges a 2x2 range, edits it as rich text, exports it and splits it back", async ({
    editorPage,
    page,
  }) => {
    // 1. Insert a table (3x3 by default, with a header row).
    await expect(editorPage.getBlockByType("table")).toHaveCount(0);
    await editorPage.clickPaletteItem("table");
    const table = page.locator(blockByType("table"));
    await expect(table).toHaveCount(1);
    // The pointer is still on the palette, so the rail stays expanded over
    // the canvas's left edge, where cell 0-0 sits. Leave it and let it close.
    await editorPage.movePointerOffSidebar();
    await expect
      .poll(() => editorPage.getSidebarRailDeclaredWidth())
      .toBe("48px");

    const cell = (row: number, col: number) =>
      table.locator(tableCell(row, col));
    const bar = (action: string) => page.locator(tableBar(action));
    const cells = table.locator(".tpl-table-cell");
    await expect(cells).toHaveCount(9);

    // A merge may not cross the header row, so turn the header off first:
    // the brief's range starts at row 0.
    await cell(0, 0).click();
    await expect(bar("merge")).toBeVisible();
    const headerSwitch = page
      .locator(SELECTORS.blockToolbar)
      .getByRole("switch", { name: "Header row" });
    await expect(headerSwitch).toHaveAttribute("aria-checked", "true");
    await headerSwitch.click();
    await expect(headerSwitch).toHaveAttribute("aria-checked", "false");
    await expect(table.locator("th.tpl-table-cell")).toHaveCount(0);

    // 2. Select 0-0, extend to 1-1, merge.
    await cell(0, 0).click();
    await expect(cell(0, 0)).toHaveClass(/tpl-table-cell--selected/);
    await cell(1, 1).click({ modifiers: ["Shift"] });
    await expect(table.locator(".tpl-table-cell--selected")).toHaveCount(4);
    await expect(bar("merge")).toBeEnabled();
    await bar("merge").click();

    // 3. One cell now covers the 2x2 range.
    await expect(cell(0, 0)).toHaveAttribute("colspan", "2");
    await expect(cell(0, 0)).toHaveAttribute("rowspan", "2");
    await expect(cells).toHaveCount(6);

    // 4. The merged cell stays selected; a second click edits it.
    await expect(cell(0, 0)).toHaveClass(/tpl-table-cell--selected/);
    await cell(0, 0).click();
    const editable = cell(0, 0).locator(
      `${SELECTORS.textEditable} [contenteditable="true"]`,
    );
    await expect(editable).toBeVisible();
    await expect(bar("merge")).toHaveCount(0);
    await placeCaretAtEnd(editable);

    await page.keyboard.type("Hi");
    await page.keyboard.press("ControlOrMeta+b");
    await page.keyboard.type("Pro");
    await expect(editable.locator("strong")).toHaveText("Pro");
    // Bold off again, so the merge tag lands after `<strong>Pro</strong>`
    // rather than inside it.
    await page.keyboard.press("ControlOrMeta+b");
    await page.keyboard.type("{{");

    const popup = page.locator(SELECTORS.mergeTagSuggestionPopup);
    await expect(popup).toBeVisible();
    const options = page
      .locator(SELECTORS.mergeTagSuggestionList)
      .getByRole("option");
    const firstOption = options.first();
    await expect(firstOption).toBeVisible();
    const tagValue = await firstOption.getAttribute("data-merge-tag-value");
    expect(tagValue).toBeTruthy();
    await firstOption.click();
    await expect(popup).toHaveCount(0);
    await expect(
      editable.locator(
        `${SELECTORS.mergeTagNode} [data-tooltip="${tagValue}"]`,
      ),
    ).toBeVisible();

    // 5. Escape leaves the cell editor for the cell selection, then clears it.
    await page.keyboard.press("Escape");
    await expect(editable).toHaveCount(0);
    await expect(cell(0, 0)).toHaveClass(/tpl-table-cell--selected/);
    await expect(bar("merge")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(table.locator(".tpl-table-cell--selected")).toHaveCount(0);
    await expect(bar("merge")).toHaveCount(0);

    // 6. The export keeps the span and the rich text.
    await expect.poll(() => getMjml(page)).toContain('colspan="2"');
    const mjml = await getMjml(page);
    expect(mjml).toContain('rowspan="2"');
    expect(mjml).toContain("<strong>Pro</strong>");
    expect(mjml).toContain(tagValue!);

    // 7. Split the merged cell back into four.
    await cell(0, 0).click();
    await expect(cell(0, 0)).toHaveClass(/tpl-table-cell--selected/);
    await expect(bar("split")).toBeEnabled();
    await bar("split").click();

    await expect(cells).toHaveCount(9);
    for (const [row, col] of [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ] as const) {
      await expect(cell(row, col)).toHaveCount(1);
      await expect(cell(row, col)).not.toHaveAttribute("colspan", /.*/);
      await expect(cell(row, col)).not.toHaveAttribute("rowspan", /.*/);
    }
    await expect(
      table.locator(
        [tableCell(0, 0), tableCell(0, 1), tableCell(1, 0), tableCell(1, 1)]
          .map((s) => `${s}.tpl-table-cell`)
          .join(", "),
      ),
    ).toHaveCount(4);
    // The content stays with the top-left cell.
    await expect(cell(0, 0).locator("strong")).toHaveText("Pro");
  });
});
