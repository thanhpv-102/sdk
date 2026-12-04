import { load } from "cheerio";
import type { CheerioAPI } from "cheerio";
import { isComment, isTag, isText } from "domhandler";
import type { AnyNode, Element } from "domhandler";
import {
  canonicalFontStack,
  generateId,
  isSafeHtmlUrl,
} from "@templatical/types";
import type { TableCellData } from "@templatical/types";
import { ensureParagraphWrapped } from "./block-mapper";

// The cell rules match `@templatical/import-mjml`'s `table-cells.ts`. The two
// importers are separate packages and can't import each other, so each keeps
// its own copy.

/** The report note for a table whose cells had markup unwrapped. */
export const LOSSY_CELL_NOTE =
  "Unsupported markup in a table cell was unwrapped; its text is kept.";

/** The report note for a table whose cells had an image removed. */
export const DROPPED_IMAGE_NOTE = "An image in a table cell was dropped.";

/**
 * The report notes for a table's cell losses: `unwrapped` when markup was
 * unwrapped with its text kept, `droppedImage` when an image was removed.
 */
export function tableCellNotes({
  unwrapped,
  droppedImage,
}: {
  unwrapped: boolean;
  droppedImage: boolean;
}): string[] {
  return [
    ...(droppedImage ? [DROPPED_IMAGE_NOTE] : []),
    ...(unwrapped ? [LOSSY_CELL_NOTE] : []),
  ];
}

/** Marks that keep their tag and carry no attributes. */
const BARE_MARKS = new Set([
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "sub",
  "sup",
]);

/** The inline styles a cell `<span>` keeps: the paragraph schema's text styles. */
const SPAN_STYLES = new Set([
  "color",
  "font-size",
  "font-family",
  "background-color",
  "line-height",
  "letter-spacing",
]);

const PARAGRAPH_STYLES = new Set(["text-align"]);

const LINK_ATTRIBUTES = new Set(["href", "target", "rel"]);

/**
 * Unsupported elements that end a paragraph when unwrapped at a cell's top
 * level, so the text on either side of them lands in separate paragraphs.
 */
const BLOCK_TAGS = new Set([
  "div",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "blockquote",
  "pre",
  "center",
  "section",
  "article",
  "header",
  "footer",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "td",
  "th",
  "caption",
  "li",
]);

/** A cell that renders blank: whitespace and non-breaking spaces only. */
const BLANK_CELL = /^(?:\s|&nbsp;|&#160;|&#xa0;|\u00a0)*$/i;

/** Parsed text that renders blank: whitespace and non-breaking spaces. */
const BLANK_TEXT = /^[\s\u00a0]*$/;

interface NormalizeState {
  /** Markup was unwrapped, keeping its text. */
  lossy: boolean;
  /** An image was removed. */
  droppedImage: boolean;
}

/**
 * Keep the declarations of `style` whose property is in `allowed`, and
 * collapse a built-in font's stack to its bare name, the way block-level
 * fonts import. Kept declarations keep their own text, so a style with
 * nothing to drop or collapse comes back byte for byte. `""` when nothing is
 * kept.
 */
function filterStyle(style: string, allowed: Set<string>): string {
  const parts = style.split(";");
  let changed = false;
  const kept: string[] = [];
  for (const part of parts) {
    if (part.trim() === "") {
      kept.push(part);
      continue;
    }
    const colon = part.indexOf(":");
    const name = (colon === -1 ? part : part.slice(0, colon))
      .trim()
      .toLowerCase();
    if (!allowed.has(name)) {
      changed = true;
      continue;
    }
    if (name === "font-family") {
      const match = /^(\s*font-family\s*:\s*)([\s\S]*?)(\s*)$/i.exec(part)!;
      const value = match[2];
      const canonical = value.includes("!") ? "" : canonicalFontStack(value);
      if (canonical && canonical !== value) {
        kept.push(`${match[1]}${canonical}${match[3]}`);
        changed = true;
        continue;
      }
    }
    kept.push(part);
  }
  if (kept.every((part) => part.trim() === "")) return "";
  return changed ? kept.join(";").trim() : style;
}

function keepOnly(el: Element, names: Set<string>): void {
  for (const name of Object.keys(el.attribs)) {
    if (!names.has(name.toLowerCase())) delete el.attribs[name];
  }
}

/** Set or drop `style` on `el` to the declarations in `allowed`. */
function keepStyles(el: Element, allowed: Set<string>): void {
  const style = filterStyle(el.attribs.style ?? "", allowed);
  for (const name of Object.keys(el.attribs)) delete el.attribs[name];
  if (style) el.attribs.style = style;
}

/** Whether `el` is kept, with its attributes reduced to the ones it keeps. */
function keepElement(el: Element, parent: AnyNode | null): boolean {
  const tag = el.tagName.toLowerCase();
  if (BARE_MARKS.has(tag) || tag === "ul" || tag === "ol") {
    keepOnly(el, new Set());
    return true;
  }
  if (tag === "p") {
    keepStyles(el, PARAGRAPH_STYLES);
    return true;
  }
  if (tag === "li") {
    const parentTag =
      parent && isTag(parent) ? parent.tagName.toLowerCase() : "";
    if (parentTag !== "ul" && parentTag !== "ol") return false;
    keepOnly(el, new Set());
    return true;
  }
  if (tag === "a") {
    const href = el.attribs.href;
    if (href === undefined || !isSafeHtmlUrl(href, "href")) return false;
    keepOnly(el, LINK_ATTRIBUTES);
    return true;
  }
  if (tag === "span") {
    keepStyles(el, SPAN_STYLES);
    return el.attribs.style !== undefined;
  }
  return false;
}

/** Normalize `el`'s descendants in place, unwrapping what isn't kept. */
function normalizeTree(
  $: CheerioAPI,
  el: Element,
  state: NormalizeState,
): void {
  for (const child of [...el.children]) {
    if (isComment(child)) {
      $(child).remove();
      continue;
    }
    if (!isTag(child)) continue;
    const kept = keepElement(child, el);
    normalizeTree($, child, state);
    if (!kept) {
      if (child.tagName.toLowerCase() === "img") state.droppedImage = true;
      else state.lossy = true;
      $(child).replaceWith($(child).contents());
    }
  }
}

type TopItem =
  | { kind: "block"; el: Element }
  | { kind: "inline"; node: AnyNode }
  | { kind: "boundary" };

/**
 * A cell's top-level content as paragraph blocks and inline runs. An
 * unsupported block element is unwrapped here, and its edges end the inline
 * run around it.
 */
function collectTop(
  nodes: AnyNode[],
  items: TopItem[],
  state: NormalizeState,
): void {
  for (const node of nodes) {
    if (isComment(node)) continue;
    if (isText(node)) {
      items.push({ kind: "inline", node });
      continue;
    }
    if (!isTag(node)) continue;
    const tag = node.tagName.toLowerCase();
    if (tag === "p" || tag === "ul" || tag === "ol") {
      items.push({ kind: "block", el: node });
    } else if (BLOCK_TAGS.has(tag)) {
      state.lossy = true;
      items.push({ kind: "boundary" });
      collectTop([...node.children], items, state);
      items.push({ kind: "boundary" });
    } else {
      items.push({ kind: "inline", node });
    }
  }
}

function hasContent(run: AnyNode[]): boolean {
  return run.some((node) => !isText(node) || node.data.trim() !== "");
}

/**
 * Cell HTML reduced to what the editor's paragraph schema holds.
 *
 * Kept: `p` (with its `text-align`), `br`, `strong`/`b`, `em`/`i`, `u`, `s`,
 * `a` with a safe `href` (keeping `href`, `target` and `rel`), `sub`, `sup`,
 * `ul`/`ol`/`li`, and `span`s styled with a color, font size, font family,
 * background color, line height or letter spacing. Other attributes and
 * style declarations are dropped. Any other element is unwrapped, keeping its
 * text, and sets `lossy`; an `img` is removed and sets `droppedImage`
 * instead. Inline content outside a paragraph or list is wrapped in `<p>`. A
 * `<p>` holding only whitespace or `&nbsp;` is emptied.
 */
export function normalizeCellHtml(html: string): {
  html: string;
  lossy: boolean;
  droppedImage?: true;
} {
  const $ = load(`<body>${html}</body>`);
  const body = $("body")[0];
  const state: NormalizeState = { lossy: false, droppedImage: false };

  const items: TopItem[] = [];
  collectTop([...body.children], items, state);

  const blocks: Element[] = [];
  let run: AnyNode[] = [];
  const flush = () => {
    if (hasContent(run)) {
      const first = run[0];
      const last = run[run.length - 1];
      if (isText(first)) first.data = first.data.trimStart();
      if (isText(last)) last.data = last.data.trimEnd();
      const $p = $("<p></p>");
      $p.append(run);
      blocks.push($p[0] as Element);
    }
    run = [];
  };
  for (const item of items) {
    if (item.kind === "inline") {
      run.push(item.node);
      continue;
    }
    flush();
    if (item.kind === "block") blocks.push(item.el);
  }
  flush();

  const $body = $(body);
  $body.empty();
  for (const block of blocks) {
    $body.append(block);
    keepElement(block, null);
    normalizeTree($, block, state);
  }
  $body.find("p").each((_, p) => {
    if (
      p.children.every((node) => isText(node) && BLANK_TEXT.test(node.data))
    ) {
      $(p).empty();
    }
  });

  return {
    html: $body.html() ?? "",
    lossy: state.lossy,
    ...(state.droppedImage ? { droppedImage: true as const } : {}),
  };
}

/**
 * One `<td>` or `<th>` as a rich table cell: its `colspan` and `rowspan`
 * when greater than 1, and its markup normalized by
 * {@link normalizeCellHtml}. A cell holding only whitespace or `&nbsp;` is
 * an empty paragraph. `lossy` and `droppedImage` are
 * {@link normalizeCellHtml}'s.
 */
export function readTableCell(
  $: CheerioAPI,
  cellEl: Element,
): { cell: TableCellData; lossy: boolean; droppedImage?: true } {
  const span = (name: string) => {
    const n = Number.parseInt($(cellEl).attr(name) ?? "", 10);
    return Number.isInteger(n) && n > 1 ? n : undefined;
  };
  const raw = $(cellEl).html() ?? "";
  const { html, ...losses } = BLANK_CELL.test(raw)
    ? { html: "", lossy: false }
    : normalizeCellHtml(raw);
  const colspan = span("colspan");
  const rowspan = span("rowspan");
  return {
    cell: {
      id: generateId(),
      content: ensureParagraphWrapped(html),
      ...(colspan ? { colspan } : {}),
      ...(rowspan ? { rowspan } : {}),
    },
    ...losses,
  };
}
