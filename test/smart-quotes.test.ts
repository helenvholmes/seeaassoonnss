import assert from "node:assert/strict";
import { test } from "node:test";
import { curlInserted, remarkSmartQuotes, smartQuotes } from "../src/lib/smart-quotes.ts";

test("double quotes open after a space and close after a word or full stop", () => {
  assert.equal(
    smartQuotes(`because, "Well ma'am, it's 5:30. Everywhere around here will be closed." And`),
    "because, “Well ma’am, it’s 5:30. Everywhere around here will be closed.” And",
  );
});

test("a quote at the very start opens", () => {
  assert.equal(smartQuotes(`"Hi," she said.`), "“Hi,” she said.");
  assert.equal(smartQuotes(`'Hi'`), "‘Hi’");
});

test("quotes nest, and open after brackets and dashes", () => {
  assert.equal(smartQuotes(`"He said 'no.'"`), "“He said ‘no.’”");
  assert.equal(smartQuotes(`("so")`), "(“so”)");
  assert.equal(smartQuotes(`then—"stop"`), "then—“stop”");
});

test("a shortened year keeps the apostrophe pointing back", () => {
  assert.equal(smartQuotes(`the '90s`), "the ’90s");
});

test("text without straight quotes is left alone", () => {
  assert.equal(smartQuotes("A summer of trains"), "A summer of trains");
});

test("the remark plugin carries context across runs of text", () => {
  const tree = {
    type: "root",
    children: [
      { type: "paragraph", children: [{ type: "text", value: '"' }, { type: "strong", children: [{ type: "text", value: "bold" }] }, { type: "text", value: '" end' }] },
      { type: "paragraph", children: [{ type: "text", value: '"new"' }] },
    ],
  };
  remarkSmartQuotes()(tree);
  const p = tree.children;
  assert.equal(p[0].children[0].value, "“");
  assert.equal(p[0].children[2].value, "” end");
  assert.equal(p[1].children[0].value, "“new”");
});

test("only the inserted text is curled, using the character before it", () => {
  // A quote typed after "said ": opens.
  assert.equal(curlInserted('said "', 5, 6), "said \u201c");
  // A quote typed after a word: closes.
  assert.equal(curlInserted('"no"', 3, 4), '"no\u201d');
  // Straight quotes outside the inserted range stay as they are.
  assert.equal(curlInserted(`5'10" it's`, 8, 10), `5'10" it\u2019s`);
});

test("only the inserted text is curled, using the character before it", () => {
  assert.equal(curlInserted('said "', 5, 6), "said \u201c");
  assert.equal(curlInserted('"no"', 3, 4), '"no\u201d');
  // Straight quotes outside the inserted range stay as they are.
  assert.equal(curlInserted(`5'10" it's`, 8, 9), `5'10" it\u2019s`);
});
