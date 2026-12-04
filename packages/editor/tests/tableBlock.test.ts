// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { shallowRef, ref, computed, reactive, nextTick } from "vue";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import type { Editor } from "@tiptap/core";
import {
  EDITOR_KEY,
  TRANSLATIONS_KEY,
  FONTS_MANAGER_KEY,
  THEME_STYLES_KEY,
  UI_THEME_KEY,
  BLOCK_DEFAULTS_KEY,
  MERGE_TAGS_KEY,
  MERGE_TAG_SYNTAX_KEY,
  ON_REQUEST_MERGE_TAG_KEY,
  ON_REQUEST_MEDIA_KEY,
  DISPLAY_CONDITIONS_KEY,
  ALLOW_CUSTOM_CONDITIONS_KEY,
  CAPABILITIES_KEY,
  POPOVER_ROOT_KEY,
  READ_ONLY_SURFACE_KEY,
} from "../src/keys";
import {
  SYNTAX_PRESETS,
  createDefaultTemplateContent,
  plainTextToRichText,
  resolveFontStack,
  type MergeTag,
  type TableBlock as TableBlockType,
  type TableCellData,
  type TableRowData,
  type TemplateContent,
} from "@templatical/types";
import en from "../src/i18n/locales/en";
import { handleEditorKeydown } from "../src/utils/keyboardShortcuts";
import TableBlock from "../src/components/blocks/TableBlock.vue";

type CellInput = Pick<TableCellData, "id" | "content"> &
  Partial<Pick<TableCellData, "colspan" | "rowspan">>;

function createTableBlock(
  rows: Array<{ id: string; cells: CellInput[] }>,
  overrides: Partial<TableBlockType> = {},
): TableBlockType {
  return reactive({
    id: "table-1",
    type: "table" as const,
    rows: rows as TableRowData[],
    hasHeaderRow: false,
    fontSize: 14,
    color: "#000",
    textAlign: "left" as const,
    fontFamily: "",
    borderWidth: 1,
    borderColor: "#ccc",
    cellPadding: 8,
    headerBackgroundColor: "",
    cellFormat: "html" as const,
    ...overrides,
  }) as TableBlockType;
}

/** A 2×2 rich table: A B / C D. */
function grid2x2(overrides: Partial<TableBlockType> = {}): TableBlockType {
  return createTableBlock(
    [
      {
        id: "r1",
        cells: [
          { id: "a", content: "<p>A</p>" },
          { id: "b", content: "<p>B</p>" },
        ],
      },
      {
        id: "r2",
        cells: [
          { id: "c", content: "<p>C</p>" },
          { id: "d", content: "<p>D</p>" },
        ],
      },
    ],
    overrides,
  );
}

interface FakeEditor {
  state: { selectedBlockId: string | null };
  content: ReturnType<typeof ref<TemplateContent>>;
  activeLocale: ReturnType<typeof ref<string | null>>;
  selectBlock: ReturnType<typeof vi.fn>;
  updateBlock: ReturnType<typeof vi.fn>;
  convertTableCellFormat: ReturnType<typeof vi.fn>;
}

/** Editor double whose writes land on the reactive block, like the core's. */
function fakeEditor(block: TableBlockType): FakeEditor {
  const content = createDefaultTemplateContent();
  content.settings.locale = "en";
  content.settings.locales = ["fr"];
  const state = reactive({ selectedBlockId: null as string | null });
  return {
    state,
    content: ref(content),
    activeLocale: ref<string | null>(null),
    selectBlock: vi.fn((id: string | null) => {
      state.selectedBlockId = id;
    }),
    updateBlock: vi.fn((_id: string, updates: Partial<TableBlockType>) => {
      Object.assign(block, updates);
    }),
    convertTableCellFormat: vi.fn(() => {
      if (block.cellFormat === "html") return;
      block.rows = block.rows.map((row) => ({
        ...row,
        cells: row.cells.map((cell) => ({
          ...cell,
          content: plainTextToRichText(cell.content ?? ""),
        })),
      }));
      block.cellFormat = "html";
    }),
  };
}

let popoverRoot: HTMLElement | null = null;
const wrappers: VueWrapper[] = [];

afterEach(() => {
  wrappers.splice(0).forEach((w) => w.unmount());
  popoverRoot?.remove();
  popoverRoot = null;
  document.body.innerHTML = "";
});

interface MountOptions {
  readOnly?: boolean;
  mergeTags?: MergeTag[];
  capabilities?: Record<string, unknown>;
}

function tableProvides(
  editor: unknown,
  opts: MountOptions = {},
): Record<symbol, unknown> {
  popoverRoot = document.createElement("div");
  document.body.appendChild(popoverRoot);
  return {
    [EDITOR_KEY as symbol]: editor,
    [TRANSLATIONS_KEY as symbol]: en,
    [FONTS_MANAGER_KEY as symbol]: {
      fonts: ref([{ label: "Default", value: "" }]),
      loadCustomFonts: async () => {},
      cleanupFontLinks: () => {},
      setCustomFontsEnabled: () => {},
      resolveFontFamily: (fontFamily: string) =>
        resolveFontStack(fontFamily, {
          customFonts: [],
          defaultFallback: "Arial, sans-serif",
        }),
    },
    [THEME_STYLES_KEY as symbol]: computed(() => ({})),
    [UI_THEME_KEY as symbol]: computed(() => "light"),
    [BLOCK_DEFAULTS_KEY as symbol]: undefined,
    [MERGE_TAGS_KEY as symbol]: shallowRef(opts.mergeTags ?? []),
    [MERGE_TAG_SYNTAX_KEY as symbol]: SYNTAX_PRESETS.liquid,
    [ON_REQUEST_MERGE_TAG_KEY as symbol]: null,
    [ON_REQUEST_MEDIA_KEY as symbol]: null,
    [DISPLAY_CONDITIONS_KEY as symbol]: [],
    [ALLOW_CUSTOM_CONDITIONS_KEY as symbol]: false,
    [CAPABILITIES_KEY as symbol]: opts.capabilities ?? {},
    [POPOVER_ROOT_KEY as symbol]: ref(popoverRoot),
    [READ_ONLY_SURFACE_KEY as symbol]: computed(() => opts.readOnly === true),
  };
}

function mountTable(
  block: TableBlockType,
  editor: unknown,
  opts: MountOptions = {},
): VueWrapper {
  const wrapper = mount(TableBlock, {
    props: { block, viewport: "desktop" },
    attachTo: document.body,
    global: { provide: tableProvides(editor, opts) },
  });
  wrappers.push(wrapper as VueWrapper);
  return wrapper as VueWrapper;
}

function cell(wrapper: VueWrapper, row: number, col: number) {
  return wrapper.get(`[data-testid="table-cell-${row}-${col}"]`);
}

function barButton(action: string): HTMLButtonElement | null {
  return (
    popoverRoot?.querySelector<HTMLButtonElement>(
      `[data-testid="table-bar-${action}"]`,
    ) ?? null
  );
}

function barShown(): boolean {
  return !!popoverRoot?.querySelector('[data-testid="table-bar-merge"]');
}

async function waitForTipTap(wrapper: VueWrapper): Promise<Editor> {
  return vi.waitFor(
    () => {
      const dom = wrapper.find(".ProseMirror");
      const editor = dom.exists()
        ? (dom.element as HTMLElement & { editor?: Editor }).editor
        : undefined;
      if (!editor) throw new Error("cell editor is loading");
      return editor;
    },
    { timeout: 15_000 },
  );
}

async function enterEditOn(
  wrapper: VueWrapper,
  row: number,
  col: number,
): Promise<Editor> {
  await cell(wrapper, row, col).trigger("click");
  await cell(wrapper, row, col).trigger("click");
  await flushPromises();
  return waitForTipTap(wrapper);
}

/** Installs the editor's real document-level shortcut handler. */
function installGlobalShortcuts(editor: FakeEditor) {
  const removeBlock = vi.fn();
  const history = { undo: vi.fn(), redo: vi.fn(), record: vi.fn() };
  const listener = (e: KeyboardEvent) =>
    handleEditorKeydown(e, {
      history: history as never,
      selectBlock: (id) => editor.selectBlock(id),
      getSelectedBlockId: () => editor.state.selectedBlockId,
      removeBlock,
    });
  document.addEventListener("keydown", listener);
  return {
    removeBlock,
    dispose: () => document.removeEventListener("keydown", listener),
  };
}

function key(target: Element, k: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", {
    key: k,
    bubbles: true,
    cancelable: true,
    composed: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

describe("TableBlock display", () => {
  it("renders spans from the grid on the cell element", () => {
    const block = createTableBlock([
      {
        id: "r1",
        cells: [{ id: "wide", content: "<p>Wide</p>", colspan: 2 }],
      },
      {
        id: "r2",
        cells: [
          { id: "x", content: "<p>X</p>" },
          { id: "y", content: "<p>Y</p>" },
        ],
      },
    ]);
    const wrapper = mountTable(block, fakeEditor(block));

    expect(cell(wrapper, 0, 0).attributes("colspan")).toBe("2");
    expect(cell(wrapper, 1, 0).attributes("colspan")).toBeUndefined();
    expect(cell(wrapper, 1, 1).text()).toBe("Y");
    expect(wrapper.findAll(".tpl-table-cell")).toHaveLength(3);
    expect(cell(wrapper, 0, 0).element.tagName).toBe("TD");
  });

  it("renders a header row as th cells", () => {
    const block = grid2x2({ hasHeaderRow: true });
    const wrapper = mountTable(block, fakeEditor(block));

    expect(cell(wrapper, 0, 0).element.tagName).toBe("TH");
    expect(cell(wrapper, 1, 0).element.tagName).toBe("TD");
  });

  it("shows HTML cell content as rich text", () => {
    const block = createTableBlock([
      {
        id: "r1",
        cells: [{ id: "c1", content: "<p><strong>Pro</strong></p>" }],
      },
    ]);
    const wrapper = mountTable(block, fakeEditor(block));

    const strong = cell(wrapper, 0, 0).find("strong");
    expect(strong.exists()).toBe(true);
    expect(strong.text()).toBe("Pro");
  });

  it("shows a legacy plain-text cell as literal text", () => {
    const block = createTableBlock(
      [{ id: "r1", cells: [{ id: "c1", content: "Tom & Jerry" }] }],
      { cellFormat: undefined },
    );
    const wrapper = mountTable(block, fakeEditor(block));

    expect(cell(wrapper, 0, 0).text()).toBe("Tom & Jerry");
  });

  it("shows the placeholder in an empty cell", () => {
    const block = createTableBlock([
      { id: "r1", cells: [{ id: "c1", content: "<p></p>" }] },
    ]);
    const wrapper = mountTable(block, fakeEditor(block));

    expect(cell(wrapper, 0, 0).text()).toBe(en.table.cellPlaceholder);
  });

  it("shows the empty state when the table has no rows", () => {
    const block = createTableBlock([]);
    const wrapper = mountTable(block, fakeEditor(block));

    expect(wrapper.find("table").exists()).toBe(false);
    expect(wrapper.text()).toBe(
      `${en.table.empty} ${en.table.addDefaultCells}`,
    );
  });

  it("puts a header cell's rowspan and the body rows in one row group", () => {
    const block = createTableBlock(
      [
        {
          id: "r1",
          cells: [
            { id: "name", content: "<p>Name</p>", rowspan: 2 },
            { id: "sales", content: "<p>Sales</p>", colspan: 2 },
          ],
        },
        {
          id: "r2",
          cells: [
            { id: "q1", content: "<p>Q1</p>" },
            { id: "q2", content: "<p>Q2</p>" },
          ],
        },
        {
          id: "r3",
          cells: [
            { id: "x", content: "<p>Ann</p>" },
            { id: "y", content: "<p>1</p>" },
            { id: "z", content: "<p>2</p>" },
          ],
        },
      ],
      { hasHeaderRow: true },
    );
    const wrapper = mountTable(block, fakeEditor(block));

    const table = wrapper.get("table").element;
    expect(table.querySelectorAll("thead")).toHaveLength(0);
    expect(table.querySelectorAll("tbody")).toHaveLength(1);
    const trs = Array.from(table.querySelectorAll("tbody > tr"));
    expect(trs).toHaveLength(3);
    const rowText = trs.map((tr) =>
      Array.from(tr.children).map((c) => `${c.tagName}:${c.textContent}`),
    );
    expect(rowText).toEqual([
      ["TH:Name", "TH:Sales"],
      ["TD:Q1", "TD:Q2"],
      ["TD:Ann", "TD:1", "TD:2"],
    ]);
    expect(cell(wrapper, 0, 0).attributes("rowspan")).toBe("2");
    expect(cell(wrapper, 0, 0).element.parentElement).toBe(trs[0]);
    expect(cell(wrapper, 1, 1).element.parentElement).toBe(trs[1]);
    expect(cell(wrapper, 1, 1).text()).toBe("Q1");
    expect(
      (cell(wrapper, 0, 0).element as HTMLElement).style.fontWeight,
    ).toBe("bold");
    expect(
      (cell(wrapper, 1, 1).element as HTMLElement).style.fontWeight,
    ).toBe("");
  });
});

describe("TableBlock empty state", () => {
  it("inserts the default 3 × 3 rich rows", async () => {
    const block = createTableBlock([], { cellFormat: undefined });
    const editor = fakeEditor(block);
    const wrapper = mountTable(block, editor);

    await wrapper.get('[data-testid="table-add-default-cells"]').trigger("click");
    await flushPromises();

    expect(editor.updateBlock).toHaveBeenCalledTimes(1);
    const [id, update] = editor.updateBlock.mock.calls[0];
    expect(id).toBe("table-1");
    expect(update.cellFormat).toBe("html");
    expect(update.rows).toHaveLength(3);
    expect(
      update.rows.map((r: TableRowData) => r.cells.map((c) => c.content)),
    ).toEqual([
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
    ]);
    expect(wrapper.findAll(".tpl-table-cell")).toHaveLength(9);
  });

  it.each([
    ["on a read-only surface", { readOnly: true }, null],
    ["in a translated locale", {}, "fr"],
  ] as const)("is disabled %s", async (_label, opts, locale) => {
    const block = createTableBlock([]);
    const editor = fakeEditor(block);
    editor.activeLocale.value = locale;
    const wrapper = mountTable(block, editor, opts);

    const button = wrapper.get('[data-testid="table-add-default-cells"]');
    expect(button.attributes("disabled")).toBe("");
    await button.trigger("click");
    expect(editor.updateBlock).not.toHaveBeenCalled();
  });
});

describe("TableBlock peer locks", () => {
  function lockedCaps() {
    return {
      collaboration: {
        lockOf: (blockId: string) =>
          blockId === "table-1"
            ? { blockId, userId: "peer", sessionId: "peer-session" }
            : null,
      },
    };
  }

  it("opens no selection, bar or cell editor on a table another session holds", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    const wrapper = mountTable(block, editor, { capabilities: lockedCaps() });

    const reachedWrapper = vi.fn();
    wrapper.element.addEventListener("click", reachedWrapper);
    await cell(wrapper, 0, 0).trigger("click");
    await cell(wrapper, 0, 0).trigger("click");
    await flushPromises();

    expect(editor.selectBlock).not.toHaveBeenCalled();
    expect(cell(wrapper, 0, 0).classes()).not.toContain(
      "tpl-table-cell--selected",
    );
    expect(barShown()).toBe(false);
    expect(wrapper.findComponent({ name: "TableCellEditor" }).exists()).toBe(
      false,
    );
    // The clicks go on to the block wrapper, whose select handler refuses them.
    expect(reachedWrapper).toHaveBeenCalledTimes(2);
  });

  it("does not drag-select a table another session holds", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    const wrapper = mountTable(block, editor, { capabilities: lockedCaps() });

    await cell(wrapper, 0, 0).trigger("mousedown", { button: 0, buttons: 1 });
    await cell(wrapper, 1, 0).trigger("mouseenter", { buttons: 1 });
    await flushPromises();

    expect(editor.selectBlock).not.toHaveBeenCalled();
    expect(cell(wrapper, 1, 0).classes()).not.toContain(
      "tpl-table-cell--selected",
    );
    expect(barShown()).toBe(false);
  });

  it("does not edit when the lock arrives after the cell was selected", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    const locked = ref(false);
    const wrapper = mountTable(block, editor, {
      capabilities: {
        collaboration: {
          lockOf: (blockId: string) =>
            locked.value
              ? { blockId, userId: "peer", sessionId: "peer-session" }
              : null,
        },
      },
    });

    await cell(wrapper, 0, 0).trigger("click");
    locked.value = true;
    await flushPromises();
    expect(barShown()).toBe(false);
    key(wrapper.get("table").element, "Enter");
    await flushPromises();
    await nextTick();

    expect(wrapper.findComponent({ name: "TableCellEditor" }).exists()).toBe(
      false,
    );
  });
});

describe("TableBlock selection and editing", () => {
  it("selects the block and the cell on the first click, without editing", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    const wrapper = mountTable(block, editor);

    await cell(wrapper, 0, 1).trigger("click");
    await flushPromises();

    expect(editor.selectBlock).toHaveBeenCalledExactlyOnceWith("table-1");
    expect(cell(wrapper, 0, 1).classes()).toContain("tpl-table-cell--selected");
    expect(cell(wrapper, 0, 0).classes()).not.toContain(
      "tpl-table-cell--selected",
    );
    expect(barShown()).toBe(true);
    expect(wrapper.find(".ProseMirror").exists()).toBe(false);
    expect(wrapper.findComponent({ name: "TableCellEditor" }).exists()).toBe(
      false,
    );
  });

  it("mounts the cell editor on a second click and hides the bar", async () => {
    const block = grid2x2();
    const wrapper = mountTable(block, fakeEditor(block));

    const tiptap = await enterEditOn(wrapper, 0, 1);

    expect(tiptap.getHTML()).toBe("<p>B</p>");
    expect(cell(wrapper, 0, 1).find(".ProseMirror").exists()).toBe(true);
    expect(barShown()).toBe(false);
  });

  it("selects another cell instead of editing when the click lands elsewhere", async () => {
    const block = grid2x2();
    const wrapper = mountTable(block, fakeEditor(block));

    await cell(wrapper, 0, 0).trigger("click");
    await cell(wrapper, 1, 1).trigger("click");
    await flushPromises();

    expect(cell(wrapper, 1, 1).classes()).toContain("tpl-table-cell--selected");
    expect(cell(wrapper, 0, 0).classes()).not.toContain(
      "tpl-table-cell--selected",
    );
    expect(wrapper.find(".ProseMirror").exists()).toBe(false);
  });

  it("keeps editing when the edited cell itself is clicked", async () => {
    const block = grid2x2();
    const wrapper = mountTable(block, fakeEditor(block));
    const tiptap = await enterEditOn(wrapper, 0, 0);

    await cell(wrapper, 0, 0).trigger("click");
    await flushPromises();

    expect(wrapper.find(".ProseMirror").exists()).toBe(true);
    expect(
      (wrapper.get(".ProseMirror").element as HTMLElement & { editor?: Editor })
        .editor,
    ).toBe(tiptap);
  });

  it("extends the selection with Shift+click, and merge writes the merged rows", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    const wrapper = mountTable(block, editor);

    await cell(wrapper, 0, 0).trigger("click");
    await cell(wrapper, 0, 1).trigger("click", { shiftKey: true });
    await flushPromises();

    expect(cell(wrapper, 0, 0).classes()).toContain("tpl-table-cell--selected");
    expect(cell(wrapper, 0, 1).classes()).toContain("tpl-table-cell--selected");
    expect(cell(wrapper, 1, 0).classes()).not.toContain(
      "tpl-table-cell--selected",
    );
    expect(barButton("merge")?.disabled).toBe(false);
    expect(barButton("split")?.disabled).toBe(true);

    barButton("merge")!.click();
    await flushPromises();

    expect(editor.updateBlock).toHaveBeenCalledExactlyOnceWith("table-1", {
      rows: [
        {
          id: "r1",
          cells: [{ id: "a", content: "<p>A</p><p>B</p>", colspan: 2 }],
        },
        {
          id: "r2",
          cells: [
            { id: "c", content: "<p>C</p>" },
            { id: "d", content: "<p>D</p>" },
          ],
        },
      ],
    });
    expect(editor.convertTableCellFormat).not.toHaveBeenCalled();
    expect(cell(wrapper, 0, 0).attributes("colspan")).toBe("2");
    expect(cell(wrapper, 0, 0).classes()).toContain("tpl-table-cell--selected");
    expect(barButton("split")?.disabled).toBe(false);
  });

  it("extends the selection by dragging across cells", async () => {
    const block = grid2x2();
    const wrapper = mountTable(block, fakeEditor(block));

    await cell(wrapper, 0, 0).trigger("mousedown", { button: 0, buttons: 1 });
    await cell(wrapper, 1, 0).trigger("mouseenter", { buttons: 1 });
    await flushPromises();

    expect(cell(wrapper, 0, 0).classes()).toContain("tpl-table-cell--selected");
    expect(cell(wrapper, 1, 0).classes()).toContain("tpl-table-cell--selected");
    expect(cell(wrapper, 0, 1).classes()).not.toContain(
      "tpl-table-cell--selected",
    );
  });

  it("does not drag-select while a cell is being edited", async () => {
    const block = grid2x2();
    const wrapper = mountTable(block, fakeEditor(block));
    await enterEditOn(wrapper, 0, 0);

    await cell(wrapper, 0, 0).trigger("mousedown", { button: 0, buttons: 1 });
    await cell(wrapper, 0, 1).trigger("mouseenter", { buttons: 1 });
    await flushPromises();

    expect(wrapper.find(".ProseMirror").exists()).toBe(true);
    expect(cell(wrapper, 0, 1).classes()).not.toContain(
      "tpl-table-cell--selected",
    );
  });

  it("splits a merged cell and selects its origin", async () => {
    const block = createTableBlock([
      { id: "r1", cells: [{ id: "wide", content: "<p>W</p>", colspan: 2 }] },
      {
        id: "r2",
        cells: [
          { id: "x", content: "<p>X</p>" },
          { id: "y", content: "<p>Y</p>" },
        ],
      },
    ]);
    const editor = fakeEditor(block);
    const wrapper = mountTable(block, editor);

    await cell(wrapper, 0, 0).trigger("click");
    await flushPromises();
    barButton("split")!.click();
    await flushPromises();

    const [, update] = editor.updateBlock.mock.calls[0];
    expect(update.rows[0].cells).toHaveLength(2);
    expect(update.rows[0].cells[0]).toEqual({
      id: "wide",
      content: "<p>W</p>",
    });
    expect(update.rows[0].cells[1].content).toBe("<p></p>");
    expect(cell(wrapper, 0, 0).classes()).toContain("tpl-table-cell--selected");
    expect(cell(wrapper, 0, 1).classes()).not.toContain(
      "tpl-table-cell--selected",
    );
  });

  it.each([
    ["insert-row-above", 3, 1],
    ["insert-row-below", 3, 2],
  ] as const)(
    "%s inserts an empty row at the right index",
    async (action, length, emptyIndex) => {
      const block = grid2x2();
      const editor = fakeEditor(block);
      const wrapper = mountTable(block, editor);

      await cell(wrapper, 1, 0).trigger("click");
      await flushPromises();
      barButton(action)!.click();
      await flushPromises();

      const [id, update] = editor.updateBlock.mock.calls[0];
      expect(id).toBe("table-1");
      expect(update.rows).toHaveLength(length);
      expect(
        update.rows[emptyIndex].cells.map((c: TableCellData) => c.content),
      ).toEqual(["<p></p>", "<p></p>"]);
    },
  );

  it.each([
    ["insert-column-left", 1, 2],
    ["insert-column-right", 2, 1],
  ] as const)(
    "%s inserts an empty column at the right index",
    async (action, emptyIndex, bIndex) => {
      const block = grid2x2();
      const editor = fakeEditor(block);
      const wrapper = mountTable(block, editor);

      await cell(wrapper, 0, 1).trigger("click");
      await flushPromises();
      barButton(action)!.click();
      await flushPromises();

      const [, update] = editor.updateBlock.mock.calls[0];
      expect(update.rows.map((r: TableRowData) => r.cells.length)).toEqual([
        3, 3,
      ]);
      expect(update.rows[0].cells[emptyIndex].content).toBe("<p></p>");
      expect(update.rows[0].cells[bIndex].content).toBe("<p>B</p>");
    },
  );

  it("deletes the selected row and column", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    const wrapper = mountTable(block, editor);

    await cell(wrapper, 0, 0).trigger("click");
    await flushPromises();
    barButton("delete-rows")!.click();
    await flushPromises();

    expect(editor.updateBlock.mock.calls[0][1].rows).toEqual([
      {
        id: "r2",
        cells: [
          { id: "c", content: "<p>C</p>" },
          { id: "d", content: "<p>D</p>" },
        ],
      },
    ]);

    await cell(wrapper, 0, 1).trigger("click");
    await flushPromises();
    barButton("delete-columns")!.click();
    await flushPromises();

    expect(editor.updateBlock.mock.calls[1][1].rows).toEqual([
      { id: "r2", cells: [{ id: "c", content: "<p>C</p>" }] },
    ]);
  });

  it("converts a legacy table before a structural change", async () => {
    const block = createTableBlock(
      [
        {
          id: "r1",
          cells: [
            { id: "a", content: "A & B" },
            { id: "b", content: "" },
          ],
        },
      ],
      { cellFormat: undefined },
    );
    const editor = fakeEditor(block);
    const wrapper = mountTable(block, editor);

    await cell(wrapper, 0, 0).trigger("click");
    await flushPromises();
    barButton("insert-row-below")!.click();
    await flushPromises();

    expect(editor.convertTableCellFormat).toHaveBeenCalledExactlyOnceWith(
      "table-1",
    );
    const [, update] = editor.updateBlock.mock.calls[0];
    expect(update.rows[0].cells.map((c: TableCellData) => c.content)).toEqual([
      "<p>A &amp; B</p>",
      "<p></p>",
    ]);
    expect(update.rows).toHaveLength(2);
    expect(
      editor.convertTableCellFormat.mock.invocationCallOrder[0],
    ).toBeLessThan(editor.updateBlock.mock.invocationCallOrder[0]);
  });

  it("clears the cell selection when another block is selected", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    const wrapper = mountTable(block, editor);

    await cell(wrapper, 0, 0).trigger("click");
    await flushPromises();
    editor.selectBlock("other");
    await flushPromises();

    expect(cell(wrapper, 0, 0).classes()).not.toContain(
      "tpl-table-cell--selected",
    );
    expect(barShown()).toBe(false);
  });

  it("clears the cell selection on a mousedown outside the table", async () => {
    const block = grid2x2();
    const wrapper = mountTable(block, fakeEditor(block));

    await cell(wrapper, 0, 0).trigger("click");
    await flushPromises();
    barButton("merge")!.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, composed: true }),
    );
    await flushPromises();
    expect(cell(wrapper, 0, 0).classes()).toContain("tpl-table-cell--selected");

    document.body.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, composed: true }),
    );
    await flushPromises();

    expect(cell(wrapper, 0, 0).classes()).not.toContain(
      "tpl-table-cell--selected",
    );
  });
});

describe("TableBlock cell writes", () => {
  it("writes the edited cell's HTML into the rows", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    const wrapper = mountTable(block, editor);
    const tiptap = await enterEditOn(wrapper, 1, 1);

    tiptap.commands.setContent("<p><strong>Done</strong></p>", {
      emitUpdate: true,
    });

    expect(editor.updateBlock).toHaveBeenLastCalledWith("table-1", {
      rows: [
        {
          id: "r1",
          cells: [
            { id: "a", content: "<p>A</p>" },
            { id: "b", content: "<p>B</p>" },
          ],
        },
        {
          id: "r2",
          cells: [
            { id: "c", content: "<p>C</p>" },
            { id: "d", content: "<p><strong>Done</strong></p>" },
          ],
        },
      ],
    });
    expect(editor.convertTableCellFormat).not.toHaveBeenCalled();
  });

  it("starts a legacy cell from its converted HTML and converts on the first write", async () => {
    const block = createTableBlock(
      [
        {
          id: "r1",
          cells: [
            { id: "a", content: "Tom & Jerry" },
            { id: "b", content: "x<y" },
          ],
        },
      ],
      { cellFormat: undefined },
    );
    const editor = fakeEditor(block);
    const wrapper = mountTable(block, editor);
    const tiptap = await enterEditOn(wrapper, 0, 0);

    expect(tiptap.getHTML()).toBe("<p>Tom &amp; Jerry</p>");

    tiptap.commands.setContent("<p>Tom</p>", { emitUpdate: true });
    tiptap.commands.setContent("<p>Tom!</p>", { emitUpdate: true });

    expect(editor.convertTableCellFormat).toHaveBeenCalledExactlyOnceWith(
      "table-1",
    );
    expect(editor.updateBlock).toHaveBeenLastCalledWith("table-1", {
      rows: [
        {
          id: "r1",
          cells: [
            { id: "a", content: "<p>Tom!</p>" },
            { id: "b", content: "<p>x&lt;y</p>" },
          ],
        },
      ],
    });
    // The echo of its own write leaves the document alone.
    expect(tiptap.getHTML()).toBe("<p>Tom!</p>");
  });

  it("writes nothing when the editor refuses to convert a legacy table", async () => {
    const block = createTableBlock(
      [{ id: "r1", cells: [{ id: "a", content: "Tom & Jerry" }] }],
      { cellFormat: undefined },
    );
    const editor = fakeEditor(block);
    const wrapper = mountTable(block, editor);
    const tiptap = await enterEditOn(wrapper, 0, 0);
    // The conversion is refused, as it is once the active locale changes
    // under an open cell editor.
    editor.convertTableCellFormat.mockImplementation(() => {});

    tiptap.commands.setContent("<p>Hello</p>", { emitUpdate: true });

    expect(editor.convertTableCellFormat).toHaveBeenCalledExactlyOnceWith(
      "table-1",
    );
    expect(editor.updateBlock).not.toHaveBeenCalled();
    expect(block.cellFormat).toBeUndefined();
    expect(block.rows).toEqual([
      { id: "r1", cells: [{ id: "a", content: "Tom & Jerry" }] },
    ]);
  });

  it("keeps the edited cell's document when a prop update changes only another cell", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    const wrapper = mountTable(block, editor);
    const tiptap = await enterEditOn(wrapper, 0, 0);
    tiptap.commands.setContent("<p>A typed</p>", { emitUpdate: true });
    const doc = tiptap.state.doc;

    block.rows = block.rows.map((row) => ({
      ...row,
      cells: row.cells.map((c) =>
        c.id === "b" ? { ...c, content: "<p>B from a peer</p>" } : c,
      ),
    }));
    await flushPromises();

    expect(tiptap.state.doc).toBe(doc);
    expect(tiptap.getHTML()).toBe("<p>A typed</p>");
    expect(cell(wrapper, 0, 1).text()).toBe("B from a peer");
  });

  it("ends editing and leaves the table on a mousedown outside it", async () => {
    const block = grid2x2();
    const wrapper = mountTable(block, fakeEditor(block));
    await enterEditOn(wrapper, 0, 0);

    document.body.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, composed: true }),
    );
    await flushPromises();

    expect(wrapper.find(".ProseMirror").exists()).toBe(false);
    expect(cell(wrapper, 0, 0).classes()).not.toContain(
      "tpl-table-cell--selected",
    );
    expect(barShown()).toBe(false);
  });

  it("keeps editing on a mousedown in another cell of the same table", async () => {
    const block = grid2x2();
    const wrapper = mountTable(block, fakeEditor(block));
    await enterEditOn(wrapper, 0, 0);

    cell(wrapper, 1, 1).element.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, composed: true }),
    );
    await flushPromises();

    expect(cell(wrapper, 0, 0).find(".ProseMirror").exists()).toBe(true);
  });
});

describe("TableBlock keyboard", () => {
  it("Enter edits the selected cell and Escape returns to cell selection", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    const shortcuts = installGlobalShortcuts(editor);
    const wrapper = mountTable(block, editor);

    await cell(wrapper, 0, 0).trigger("click");
    const enter = key(wrapper.get("table").element, "Enter");
    expect(enter.defaultPrevented).toBe(true);
    const tiptap = await waitForTipTap(wrapper);
    expect(tiptap.getHTML()).toBe("<p>A</p>");

    const escape = key(tiptap.view.dom, "Escape");
    await flushPromises();

    expect(escape.defaultPrevented).toBe(true);
    expect(wrapper.find(".ProseMirror").exists()).toBe(false);
    expect(cell(wrapper, 0, 0).classes()).toContain("tpl-table-cell--selected");
    expect(editor.selectBlock).not.toHaveBeenCalledWith(null);
    shortcuts.dispose();
  });

  it("Backspace, Delete and Enter while editing never delete or deselect the table", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    const shortcuts = installGlobalShortcuts(editor);
    const wrapper = mountTable(block, editor);
    const tiptap = await enterEditOn(wrapper, 0, 0);

    key(tiptap.view.dom, "Backspace");
    key(tiptap.view.dom, "Delete");
    key(tiptap.view.dom, "Enter");
    await flushPromises();

    expect(shortcuts.removeBlock).not.toHaveBeenCalled();
    expect(editor.selectBlock).not.toHaveBeenCalledWith(null);
    expect(editor.state.selectedBlockId).toBe("table-1");
    expect(wrapper.find(".ProseMirror").exists()).toBe(true);
    shortcuts.dispose();
  });

  it("Backspace and Delete with cells selected do not delete the table", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    const shortcuts = installGlobalShortcuts(editor);
    const wrapper = mountTable(block, editor);

    await cell(wrapper, 0, 0).trigger("click");
    const table = wrapper.get("table").element;
    const backspace = key(table, "Backspace");
    const del = key(table, "Delete");

    expect(backspace.defaultPrevented).toBe(true);
    expect(del.defaultPrevented).toBe(true);
    expect(shortcuts.removeBlock).not.toHaveBeenCalled();
    expect(editor.updateBlock).not.toHaveBeenCalled();
    shortcuts.dispose();
  });

  it("Escape clears the cell selection first, then the block selection", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    const shortcuts = installGlobalShortcuts(editor);
    const wrapper = mountTable(block, editor);

    await cell(wrapper, 0, 0).trigger("click");
    const table = wrapper.get("table").element;
    key(table, "Escape");
    await flushPromises();

    expect(cell(wrapper, 0, 0).classes()).not.toContain(
      "tpl-table-cell--selected",
    );
    expect(editor.state.selectedBlockId).toBe("table-1");

    key(table, "Escape");
    expect(editor.state.selectedBlockId).toBeNull();
    shortcuts.dispose();
  });

  it("focuses the table when a cell is selected so keys reach it", async () => {
    const block = grid2x2();
    const wrapper = mountTable(block, fakeEditor(block));

    await cell(wrapper, 0, 0).trigger("click");

    expect(document.activeElement).toBe(wrapper.get("table").element);
  });

  it("Tab moves the edit to the next cell", async () => {
    const block = grid2x2();
    const wrapper = mountTable(block, fakeEditor(block));
    const tiptap = await enterEditOn(wrapper, 0, 0);

    const tab = key(tiptap.view.dom, "Tab");
    await flushPromises();
    const next = await waitForTipTap(wrapper);

    expect(tab.defaultPrevented).toBe(true);
    expect(cell(wrapper, 0, 1).find(".ProseMirror").exists()).toBe(true);
    expect(next.getHTML()).toBe("<p>B</p>");
  });

  // A browser's Escape carries keyCode 27, and ProseMirror calls
  // `preventDefault()` on every keydown with that code (`captureKeyDown`).
  // The event below matches that, so the view treats it like a real Escape.
  function browserEscape(target: Element): KeyboardEvent {
    return key(target, "Escape", { keyCode: 27 });
  }

  it("Escape that ProseMirror handles returns to the cell selection and keeps the block selected", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    const shortcuts = installGlobalShortcuts(editor);
    const wrapper = mountTable(block, editor);
    const tiptap = await enterEditOn(wrapper, 0, 0);
    editor.selectBlock.mockClear();

    const escape = browserEscape(tiptap.view.dom);
    await flushPromises();

    expect(escape.defaultPrevented).toBe(true);
    expect(wrapper.find(".ProseMirror").exists()).toBe(false);
    expect(cell(wrapper, 0, 0).classes()).toContain("tpl-table-cell--selected");
    expect(editor.selectBlock).not.toHaveBeenCalledWith(null);
    expect(editor.state.selectedBlockId).toBe("table-1");
    expect(barShown()).toBe(true);
    expect(document.activeElement).toBe(wrapper.get("table").element);
    shortcuts.dispose();
  });

  it("Escape with the merge-tag suggestion open closes only the popup", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    const shortcuts = installGlobalShortcuts(editor);
    const wrapper = mountTable(block, editor, {
      mergeTags: [{ label: "First name", value: "{{first_name}}" }],
    });
    const tiptap = await enterEditOn(wrapper, 0, 0);
    tiptap.chain().focus("end").insertContent("{{").run();
    const popup = () =>
      document.querySelector('[data-testid="merge-tag-suggestion-popup"]');
    await vi.waitFor(() => expect(popup()).not.toBeNull());
    editor.selectBlock.mockClear();

    browserEscape(tiptap.view.dom);
    await flushPromises();

    expect(popup()).toBeNull();
    expect(cell(wrapper, 0, 0).find(".ProseMirror").exists()).toBe(true);
    expect(editor.selectBlock).not.toHaveBeenCalledWith(null);
    expect(editor.state.selectedBlockId).toBe("table-1");

    // The next Escape leaves the editor.
    browserEscape(tiptap.view.dom);
    await flushPromises();

    expect(wrapper.find(".ProseMirror").exists()).toBe(false);
    expect(cell(wrapper, 0, 0).classes()).toContain("tpl-table-cell--selected");
    expect(editor.state.selectedBlockId).toBe("table-1");
    shortcuts.dispose();
  });
});

describe("TableBlock surfaces and locales", () => {
  it("allows no selection and no edit on a read-only surface", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    const wrapper = mountTable(block, editor, { readOnly: true });

    await cell(wrapper, 0, 0).trigger("click");
    await cell(wrapper, 0, 0).trigger("click");
    key(wrapper.get("table").element, "Enter");
    await flushPromises();

    expect(editor.selectBlock).not.toHaveBeenCalled();
    expect(cell(wrapper, 0, 0).classes()).not.toContain(
      "tpl-table-cell--selected",
    );
    expect(barShown()).toBe(false);
    expect(wrapper.findComponent({ name: "TableCellEditor" }).exists()).toBe(
      false,
    );
    expect(wrapper.get("table").attributes("tabindex")).toBeUndefined();
  });

  it("locks the bar in a translated locale", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    editor.activeLocale.value = "fr";
    const wrapper = mountTable(block, editor);

    await cell(wrapper, 0, 0).trigger("click");
    await cell(wrapper, 0, 1).trigger("click", { shiftKey: true });
    await flushPromises();

    const fieldset = popoverRoot!.querySelector("fieldset")!;
    expect(fieldset.disabled).toBe(true);
    barButton("merge")!.click();
    expect(editor.updateBlock).not.toHaveBeenCalled();
  });

  it("edits an HTML table's cell text in a translated locale", async () => {
    const block = grid2x2();
    const editor = fakeEditor(block);
    editor.activeLocale.value = "fr";
    const wrapper = mountTable(block, editor);

    const tiptap = await enterEditOn(wrapper, 0, 0);

    expect(tiptap.getHTML()).toBe("<p>A</p>");
  });

  it("refuses to edit a legacy table's cell in a translated locale", async () => {
    const block = createTableBlock(
      [{ id: "r1", cells: [{ id: "a", content: "Legacy" }] }],
      { cellFormat: undefined },
    );
    const editor = fakeEditor(block);
    editor.activeLocale.value = "fr";
    const wrapper = mountTable(block, editor);

    await cell(wrapper, 0, 0).trigger("click");
    await cell(wrapper, 0, 0).trigger("click");
    key(wrapper.get("table").element, "Enter");
    await flushPromises();
    await nextTick();

    expect(wrapper.findComponent({ name: "TableCellEditor" }).exists()).toBe(
      false,
    );
    expect(cell(wrapper, 0, 0).attributes("title")).toBe(
      "Edit this table once in the default language to enable rich text.",
    );
    expect(editor.convertTableCellFormat).not.toHaveBeenCalled();
  });

  it("gives no legacy tooltip in the default locale", () => {
    const block = createTableBlock(
      [{ id: "r1", cells: [{ id: "a", content: "Legacy" }] }],
      { cellFormat: undefined },
    );
    const wrapper = mountTable(block, fakeEditor(block));

    expect(cell(wrapper, 0, 0).attributes("title")).toBeUndefined();
  });
});
