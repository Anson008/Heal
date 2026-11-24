import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const source = await readFile(new URL("../src/scorecard.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { METRICS, score, scorecard } = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
const componentSource = await readFile(new URL("../src/GreenspaceScorecard.tsx", import.meta.url), "utf8");
const componentJs = ts.transpileModule(componentSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const componentModule = { exports: {} };
const require = createRequire(import.meta.url);
const componentRequire = (name) => name === "./scorecard" ? { scorecard } : require(name);
new Function("require", "module", "exports", componentJs)(componentRequire, componentModule, componentModule.exports);
const Scorecard = componentModule.exports.default;

const reference = Object.fromEntries(METRICS.map((metric) => [metric.key, metric.mean]));
reference.CA = 0;

test("reference means score 50 and preferred directions are applied", () => {
  for (const metric of METRICS) {
    assert.equal(score(metric, metric.mean), 50);
    assert.ok(score(metric, metric.mean + metric.sd * metric.direction) > 50);
    assert.ok(score(metric, metric.mean - metric.sd * metric.direction) < 50);
  }
});

test("comparison ranks proposed scores, retains existing scores and uses all measured metrics", () => {
  const before = { ...reference, PD: 2073 + 1904, PLAND: 31.6 - 13 };
  const after = { ...reference, PD: 2073 - 1904, PLAND: 31.6 - 26 };
  const rows = scorecard(before, after);
  assert.equal(rows.length, 6);
  assert.equal(rows[0].key, "PLAND");
  assert.equal(rows[0].beforeScore, 16);
  assert.equal(rows[0].currentScore, 2);
  const fragmentation = rows.find((row) => row.key === "PD");
  assert.equal(fragmentation.beforeScore, 16);
  assert.equal(fragmentation.currentScore, 84);
  assert.deepEqual(rows.map((row) => row.currentScore), [...rows.map((row) => row.currentScore)].sort((a, b) => a - b));
});

test("single plan uses its own values and extreme scores stay within bounds", () => {
  const rows = scorecard({ ...reference, PLAND: 100, PD: 100000 });
  assert.equal(rows.find((row) => row.key === "PLAND").currentScore, 100);
  assert.equal(rows.find((row) => row.key === "PD").currentScore, 0);
  assert.ok(rows.every((row) => row.before === row.current && row.beforeScore === row.currentScore));
});

test("comparison renders both plan measurements and scores for all six metrics", () => {
  const before = { ...reference, PLAND: 18.6 };
  const after = { ...reference, PLAND: 44.6 };
  const html = renderToStaticMarkup(createElement(Scorecard, { before, after }));
  assert.equal((html.match(/class="wb-score-top"/g) ?? []).length, 6);
  assert.match(html, /<strong>44\.6<\/strong> %<span class="wb-score-previous"> · was 18\.6<\/span>/);
  assert.match(html, /existing score 16, proposed score 84 out of 100/);
  assert.match(html, /Approximate reference score: <strong>84\/100<\/strong> <span class="wb-score-delta-up">\(\+68 pts\)<\/span>/);
});

test("single plan renders without comparison labels", () => {
  const html = renderToStaticMarkup(createElement(Scorecard, { before: reference }));
  assert.equal((html.match(/<article /g) ?? []).length, 6);
  assert.doesNotMatch(html, /class="wb-score-previous"/);
  assert.match(html, /uploaded.*plan/);
});
