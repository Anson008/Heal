import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(
  new URL("../src/appSettings.ts", import.meta.url),
  "utf8",
);
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext },
}).outputText;
const { getTutorialOnLaunch, setTutorialOnLaunch } = await import(
  `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`
);

function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test("tutorial is enabled by default and respects the saved launch preference", () => {
  assert.equal(getTutorialOnLaunch(createStorage()), true);
  assert.equal(
    getTutorialOnLaunch(createStorage({ "heal.showTutorialOnLaunch": "false" })),
    false,
  );
  assert.equal(
    getTutorialOnLaunch(createStorage({ "heal.showTutorialOnLaunch": "true" })),
    true,
  );
});

test("tutorial launch preference can be changed and persisted", () => {
  const storage = createStorage();
  setTutorialOnLaunch(false, storage);
  assert.equal(getTutorialOnLaunch(storage), false);
  setTutorialOnLaunch(true, storage);
  assert.equal(getTutorialOnLaunch(storage), true);
});
