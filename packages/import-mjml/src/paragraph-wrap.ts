/**
 * The editor's rich-text blocks assume a block-level wrapper, so bare text gets
 * one. Mirrors `ensureParagraphWrapped` in `@templatical/import-html`.
 */
export function ensureParagraphWrapped(html: string): string {
  const trimmed = html.trim();
  if (trimmed === "") return "<p></p>";
  if (/^<(p|h[1-6]|ul|ol|blockquote|div)\b/i.test(trimmed)) return trimmed;
  return `<p>${trimmed}</p>`;
}
