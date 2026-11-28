import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../src/impact.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { calculateImpact, calculateBurden, totalBurden, parseCost, formatCost, unformatCost, changeDirection, totalImpact, tenYearSavings, savingsBarPercent } = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);

test("single-plan burden uses prevalence per 1,000 and unrounded editable costs", () => {
  const first = calculateBurden(12.345, 1000.5);
  assert.equal(first.affectedResidents, 123.45);
  assert.equal(first.annualCost, 123.45 * 1000.5);
  const second = calculateBurden(5, 0);
  assert.equal(second.annualCost, 0);
  assert.equal(totalBurden([first, second]).affectedResidents, 173.45);
  assert.equal(totalBurden([first, second]).annualCost, first.annualCost);
});

test("single-plan burden reports unavailable costs and overflow", () => {
  assert.equal(calculateBurden(5, null).annualCost, null);
  assert.equal(calculateBurden(100, Number.MAX_VALUE).annualCost, null);
  assert.equal(totalBurden([calculateBurden(10, 5), calculateBurden(5, null)]).annualCost, null);
  assert.equal(totalBurden([calculateBurden(10, Number.MAX_VALUE / 100), calculateBurden(10, Number.MAX_VALUE / 100)]).annualCost, null);
});

test("formats costs without rounding and accepts properly grouped values", () => {
  assert.equal(formatCost("12022"), "12,022");
  assert.equal(formatCost("1234567.050"), "1,234,567.050");
  assert.equal(formatCost("1000."), "1,000.");
  assert.equal(unformatCost("1,234,567.050"), "1234567.050");
  assert.equal(parseCost("1,234.50"), 1234.5);
  assert.equal(formatCost("12,34"), "12,34");
  assert.equal(parseCost("12,34"), null);
  assert.equal(formatCost("-1234"), "-1234");
});

test("calculates fewer cases and annual savings per 1,000 residents", () => {
  const result = calculateImpact(12, 11.5, 4000);
  assert.equal(result.change, -0.5);
  assert.equal(result.fewerResidents, 5);
  assert.equal(result.savings, 20000);
  const total = totalImpact([result, calculateImpact(5, 5.2, 1000)]);
  assert.ok(Math.abs(total.fewerResidents - 3) < 1e-10);
  assert.ok(Math.abs(total.savings - 18000) < 1e-10);
});

test("handles increased prevalence, zero change and editable zero costs", () => {
  const increased = calculateImpact(10, 11, 100);
  assert.equal(increased.fewerResidents, -10);
  assert.equal(increased.savings, -1000);
  assert.equal(calculateImpact(10, 10, 100).savings, 0);
  assert.equal(calculateImpact(10, 9, parseCost("0")).savings, 0);
});

test("invalid cost suppresses savings totals rather than substituting a value", () => {
  for (const input of ["", " ", "-1", "Infinity", "invalid"]) assert.equal(parseCost(input), null);
  const valid = calculateImpact(12, 11, 100);
  const invalid = calculateImpact(10, 9, parseCost(""));
  assert.equal(invalid.savings, null);
  assert.equal(totalImpact([valid, invalid]).savings, null);
  assert.equal(totalImpact([valid, invalid]).fewerResidents, 20);
});

test("direction follows the sign even for very small changes", () => {
  assert.equal(changeDirection(-0.02), "down");
  assert.equal(changeDirection(0.02), "up");
  assert.equal(changeDirection(0), "flat");
  assert.equal(changeDirection(-0.001), "down");
  assert.equal(changeDirection(0.001), "up");
});

test("ten-year savings remain signed and unavailable when the annual value is unavailable or overflows", () => {
  assert.equal(tenYearSavings(125.5), 1255);
  assert.equal(tenYearSavings(-100), -1000);
  assert.equal(tenYearSavings(0), 0);
  assert.equal(tenYearSavings(null), null);
  assert.equal(tenYearSavings(Number.MAX_VALUE), null);
});

test("savings bars scale to the largest absolute value, including negative and zero values", () => {
  assert.equal(savingsBarPercent(200, 400), 50);
  assert.equal(savingsBarPercent(-400, 400), 100);
  assert.equal(savingsBarPercent(0, 400), 0);
  assert.equal(savingsBarPercent(0, 0), 0);
  assert.equal(savingsBarPercent(200, 800), 25);
});
