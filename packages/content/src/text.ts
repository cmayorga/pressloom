/**
 * Article bodies are plain text (paragraphs separated by blank lines). The web renders
 * them as escaped text nodes, so no HTML from a model can ever reach the page.
 */
export function paragraphs(body: string): string[] {
  return body
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean);
}
