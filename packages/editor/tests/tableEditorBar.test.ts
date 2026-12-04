// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { computed, nextTick, ref } from "vue";
import TableEditorBar from "../src/components/blocks/TableEditorBar.vue";
import ToolbarIconButton from "../src/components/toolbar/ToolbarIconButton.vue";
import en from "../src/i18n/locales/en";
import {
  POPOVER_ROOT_KEY,
  THEME_STYLES_KEY,
  TRANSLATIONS_KEY,
  UI_THEME_KEY,
} from "../src/keys";
import { mountEditor } from "./helpers/mount";
import { Bold } from "@lucide/vue";

type BarProps = {
  position: { top: number; left: number };
  canMerge: boolean;
  canSplit: boolean;
  canDeleteRows: boolean;
  canDeleteColumns: boolean;
  structureLocked: boolean;
};

const baseProps: BarProps = {
  position: { top: 40, left: 120 },
  canMerge: true,
  canSplit: true,
  canDeleteRows: true,
  canDeleteColumns: true,
  structureLocked: false,
};

const roots: HTMLElement[] = [];
const wrappers: Array<{ unmount: () => void }> = [];

afterEach(() => {
  wrappers.splice(0).forEach((w) => w.unmount());
  roots.splice(0).forEach((r) => r.remove());
});

function mountBar(
  overrides: Partial<BarProps> = {},
  options: { withRoot?: boolean } = {},
) {
  const root = document.createElement("div");
  document.body.appendChild(root);
  roots.push(root);
  const wrapper = mountEditor(TableEditorBar, {
    props: { ...baseProps, ...overrides },
    provides: {
      [TRANSLATIONS_KEY]: en,
      [THEME_STYLES_KEY]: computed(() => ({ "--tpl-bg": "#101010" })),
      [UI_THEME_KEY]: computed(() => "dark"),
      [POPOVER_ROOT_KEY]: ref(options.withRoot === false ? null : root),
    },
  });
  wrappers.push(wrapper);
  return { wrapper, root };
}

function button(root: HTMLElement, action: string): HTMLButtonElement {
  const el = root.querySelector<HTMLButtonElement>(
    `[data-testid="table-bar-${action}"]`,
  );
  if (!el) throw new Error(`missing table-bar-${action}`);
  return el;
}

describe("TableEditorBar", () => {
  it("teleports a themed toolbar into the popover root at the given position", () => {
    const { root } = mountBar();
    const bar = root.querySelector<HTMLElement>('[role="toolbar"]');
    expect(bar).not.toBeNull();
    expect(bar!.parentElement).toBe(root);
    expect(bar!.getAttribute("aria-label")).toBe("Table tools");
    expect(bar!.getAttribute("data-tpl-theme")).toBe("dark");
    expect(bar!.classList.contains("tpl")).toBe(true);
    expect(bar!.classList.contains("tpl-text-toolbar")).toBe(true);
    expect(bar!.style.getPropertyValue("--tpl-bg")).toBe("#101010");
    expect(bar!.style.top).toBe("40px");
    expect(bar!.style.left).toBe("120px");
    expect(bar!.style.transform).toBe("translateY(-100%)");
  });

  it("renders nothing without a popover root", () => {
    mountBar({}, { withRoot: false });
    expect(document.querySelector('[role="toolbar"]')).toBeNull();
  });

  it("labels every button with its English copy", () => {
    const { root } = mountBar();
    const labels = [
      ["insert-row-above", "Insert row above"],
      ["insert-row-below", "Insert row below"],
      ["insert-column-left", "Insert column left"],
      ["insert-column-right", "Insert column right"],
      ["merge", "Merge cells"],
      ["split", "Split cell"],
      ["delete-rows", "Delete row"],
      ["delete-columns", "Delete column"],
    ];
    for (const [action, label] of labels) {
      expect(button(root, action!).getAttribute("aria-label")).toBe(label);
    }
  });

  it.each([
    ["insert-row-above", "insertRow", ["above"]],
    ["insert-row-below", "insertRow", ["below"]],
    ["insert-column-left", "insertColumn", ["left"]],
    ["insert-column-right", "insertColumn", ["right"]],
    ["merge", "merge", []],
    ["split", "split", []],
    ["delete-rows", "deleteRows", []],
    ["delete-columns", "deleteColumns", []],
  ] as const)("clicking %s emits %s", async (action, event, payload) => {
    const { wrapper, root } = mountBar();
    button(root, action).click();
    await nextTick();
    expect(wrapper.emitted(event)).toEqual([[...payload]]);
    const others = Object.keys(wrapper.emitted()).filter(
      (name) => name !== event && name !== "click",
    );
    expect(others).toEqual([]);
  });

  it("enables every button when every action is allowed", () => {
    const { root } = mountBar();
    const disabled = [...root.querySelectorAll("button")].filter(
      (b) => b.disabled,
    );
    expect(disabled).toEqual([]);
  });

  it.each([
    ["canMerge", "merge", "merge"],
    ["canSplit", "split", "split"],
    ["canDeleteRows", "delete-rows", "deleteRows"],
    ["canDeleteColumns", "delete-columns", "deleteColumns"],
  ] as const)(
    "with %s false, %s is disabled and emits nothing on click",
    async (prop, action, event) => {
      const { wrapper, root } = mountBar({ [prop]: false });
      const target = button(root, action);
      expect(target.disabled).toBe(true);
      target.click();
      await nextTick();
      expect(wrapper.emitted(event)).toBeUndefined();
      const stillEnabled = [...root.querySelectorAll("button")]
        .filter((b) => !b.disabled)
        .map((b) => b.dataset.testid);
      expect(stillEnabled).toHaveLength(7);
      expect(stillEnabled).not.toContain(`table-bar-${action}`);
    },
  );

  it("locks the structure with a disabled, inert fieldset and a tooltip", () => {
    const { root } = mountBar({ structureLocked: true });
    const bar = root.querySelector<HTMLElement>('[role="toolbar"]')!;
    const fieldset = bar.querySelector("fieldset")!;
    expect(fieldset.disabled).toBe(true);
    expect(fieldset.hasAttribute("inert")).toBe(true);
    expect(bar.getAttribute("title")).toBe(
      "Edit the table structure in the default language.",
    );
  });

  it("leaves the fieldset enabled and shows no tooltip when unlocked", () => {
    const { root } = mountBar({ structureLocked: false });
    const bar = root.querySelector<HTMLElement>('[role="toolbar"]')!;
    const fieldset = bar.querySelector("fieldset")!;
    expect(fieldset.disabled).toBe(false);
    expect(fieldset.hasAttribute("inert")).toBe(false);
    expect(bar.hasAttribute("title")).toBe(false);
  });
});

describe("ToolbarIconButton disabled", () => {
  it("binds disabled to the native attribute", () => {
    const wrapper = mountEditor(ToolbarIconButton, {
      props: { icon: Bold, label: "Bold", disabled: true },
    });
    expect(wrapper.props("disabled")).toBe(true);
    expect((wrapper.element as HTMLButtonElement).disabled).toBe(true);
  });

  it("stays enabled when disabled is omitted", () => {
    const wrapper = mountEditor(ToolbarIconButton, {
      props: { icon: Bold, label: "Bold" },
    });
    expect((wrapper.element as HTMLButtonElement).disabled).toBe(false);
    expect(wrapper.attributes("disabled")).toBeUndefined();
  });
});
