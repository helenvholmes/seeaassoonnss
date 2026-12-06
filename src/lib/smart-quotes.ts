/**
 * Straight quotes become curly ones, the way a typesetter would set them:
 * "Well ma'am" → “Well ma’am”. The stored text keeps whatever the author typed;
 * this runs when the text is shown.
 */

/** After these (or at the start), a quote opens; after anything else it closes. */
const OPENS_AFTER = /[\s([{—–\-“‘/]/;

/**
 * Curls the straight quotes in `text`. `before` is the character just ahead of
 * the text (from a neighbouring run of text, say), or "" at the start.
 */
export function smartQuotes(text: string, before = ""): string {
  if (!text.includes('"') && !text.includes("'")) return text;
  let out = "";
  let prev = before;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    let next = ch;
    if (ch === '"') {
      next = prev === "" || OPENS_AFTER.test(prev) ? "“" : "”";
    } else if (ch === "'") {
      // An apostrophe that starts a shortened year ('90s) points the closing way.
      const opens = (prev === "" || OPENS_AFTER.test(prev)) && !/\d/.test(text[i + 1] ?? "");
      next = opens ? "‘" : "’";
    }
    out += next;
    prev = next;
  }
  return out;
}

type MdNode = { type: string; value?: string; children?: MdNode[] };

/**
 * A remark plugin: curls the quotes in every run of text, carrying the last
 * character across runs, so `"**bold**"` closes after the bold.
 */
export function remarkSmartQuotes() {
  return (tree: MdNode) => {
    let prev = "";
    const visit = (node: MdNode) => {
      if (node.type === "paragraph") prev = "";
      if (node.type === "break") prev = "\n";
      if (node.type === "text" && typeof node.value === "string") {
        node.value = smartQuotes(node.value, prev);
        if (node.value) prev = node.value[node.value.length - 1];
      }
      node.children?.forEach(visit);
    };
    visit(tree);
  };
}
