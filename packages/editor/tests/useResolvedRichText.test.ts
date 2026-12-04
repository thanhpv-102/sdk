// @vitest-environment jsdom
// jsdom, as in sanitizeHtml.test.ts: DOMPurify does not sanitize under happy-dom.
import { computed, defineComponent, h, shallowRef } from "vue";
import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import type { MergeTag } from "@templatical/types";
import { MERGE_TAGS_KEY, USE_MERGE_TAG_SAMPLES_KEY } from "../src/keys";
import { useResolvedRichText } from "../src/composables/useResolvedRichText";

const TAGS: MergeTag[] = [
  { label: "First Name", value: "{{first_name}}", sample: "Ada" },
];

function resolve(html: string, useSamples: boolean): string {
  let output = "";
  const Probe = defineComponent({
    setup() {
      const resolved = useResolvedRichText(() => html);
      output = resolved.value;
      return () => h("div");
    },
  });
  mount(Probe, {
    global: {
      provide: {
        [MERGE_TAGS_KEY as symbol]: shallowRef(TAGS),
        [USE_MERGE_TAG_SAMPLES_KEY as symbol]: computed(() => useSamples),
      },
    },
  });
  return output;
}

describe("useResolvedRichText", () => {
  const cell = '<p>Hi <span data-merge-tag="{{first_name}}">x</span></p>';

  it("shows a data merge tag's sample as plain text in sample mode", () => {
    expect(resolve(cell, true)).toBe("<p>Hi Ada</p>");
  });

  it("shows a data merge tag's label outside sample mode", () => {
    expect(resolve(cell, false)).toBe(
      '<p>Hi <span data-merge-tag="{{first_name}}">First Name</span></p>',
    );
  });

  it("strips an onerror handler from an image", () => {
    expect(resolve('<p><img src="x.png" onerror="alert(1)"></p>', false)).toBe(
      '<p><img src="x.png"></p>',
    );
  });

  it("fills an empty paragraph for display", () => {
    expect(resolve("<p>A</p><p></p>", false)).toBe("<p>A</p><p>&nbsp;</p>");
  });
});
