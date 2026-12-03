import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const html = await readFile(new URL("../../api/desktop/splash.html", import.meta.url), "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

function openSplash(getStatus) {
  const elements = Object.fromEntries(
    ["status", "heading", "loader"].map((id) => [
      id,
      { textContent: "", hidden: false, classList: { add() {} } },
    ]),
  );
  let onReady;
  let nextUpdate;
  let navigatedTo;
  const window = {
    pywebview: { api: { get_startup_status: getStatus } },
    location: { replace: (url) => { navigatedTo = url; } },
    addEventListener: (_event, callback) => { onReady = callback; },
  };
  runInNewContext(script, {
    document: { getElementById: (id) => elements[id] },
    window,
    setTimeout: (callback) => { nextUpdate = callback; },
  });
  return {
    elements,
    start: () => onReady(),
    update: () => nextUpdate(),
    navigatedTo: () => navigatedTo,
  };
}

test("splash reports model progress before opening the ready workspace", async () => {
  const results = [
    { state: "starting", message: "Loading prediction models (1 of 6)..." },
    { state: "ready", url: "http://127.0.0.1:1234" },
  ];
  const splash = openSplash(async () => results.shift());

  await splash.start();
  assert.equal(splash.elements.status.textContent, "Loading prediction models (1 of 6)...");
  assert.equal(splash.navigatedTo(), undefined);
  await splash.update();
  assert.equal(splash.navigatedTo(), "http://127.0.0.1:1234");
});

test("splash shows startup failures instead of navigating", async () => {
  const splash = openSplash(async () => ({ state: "error", message: "Model loading failed" }));

  await splash.start();
  assert.equal(splash.elements.heading.textContent, "Unable to start");
  assert.equal(splash.elements.status.textContent, "Model loading failed");
  assert.equal(splash.elements.loader.hidden, true);
  assert.equal(splash.navigatedTo(), undefined);
});
