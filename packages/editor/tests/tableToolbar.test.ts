// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { createTableBlock } from "@templatical/types";
import type { TableBlock } from "@templatical/types";
import TableToolbar from "../src/components/toolbar/TableToolbar.vue";
import { mountEditor } from "./helpers/mount";

function mountIt(block: TableBlock) {
  return mountEditor(TableToolbar, {
    props: {
      block,
      fontFamilies: [{ value: "", label: "Default" }],
    },
  });
}

describe("TableToolbar", () => {
  // Rows and columns are edited on the canvas through TableEditorBar.
  it("renders no row or column dimension controls", () => {
    const wrapper = mountIt(createTableBlock() as TableBlock);

    expect(wrapper.text()).not.toContain("table.dimensions");
    expect(wrapper.text()).not.toContain("table.rows");
    expect(wrapper.text()).not.toContain("table.columns");
    // The counters' -/+ steppers.
    expect(wrapper.find(".lucide-minus").exists()).toBe(false);
    expect(wrapper.find(".lucide-plus").exists()).toBe(false);
  });

  it("keeps the table-wide controls", async () => {
    const wrapper = mountIt(createTableBlock() as TableBlock);

    expect(wrapper.text()).toContain("table.hasHeaderRow");
    expect(wrapper.text()).toContain("table.borderColor");
    expect(wrapper.text()).toContain("table.cellPadding");

    const padding = wrapper
      .findAll('input[type="number"]')
      .find((input) => input.attributes("max") === "30")!;
    await padding.setValue("12");

    expect(wrapper.emitted("update")).toEqual([[{ cellPadding: 12 }]]);
  });
});
