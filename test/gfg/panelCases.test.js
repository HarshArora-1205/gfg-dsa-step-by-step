"use strict";
/** The extension side of the test-case messages (out/commands.js), driven through a real panel. */
const assert = require("assert");
const fs = require("fs");
const { vscode, out, detailOf, summaryOf, solvedTemplate, serveFixtures, startExtension, PROBLEMS } = require("./support");
const { test, skipIfMissing, wait, waitFor } = require("../support/harness");
const { createWebview } = require("../support/dom");
const { defaultCases, caseToRunnable, getCases } = out("commands.js");

const scaledSum = detailOf(PROBLEMS.scaledSum);
const KEY = "gfgPractice.cases";

test("defaultCases: one editable case per example", () => {
  assert.deepStrictEqual(defaultCases(scaledSum), [
    { mode: "args", args: ["3", "4"], raw: "3\n4", expected: "15", display: "a = 3, b = 4" },
    { mode: "args", args: ["2", "-5"], raw: "2\n-5", expected: "-8", display: "a = 2, b = -5" }
  ]);
});

test("defaultCases: the judge's case without examples, empty boxes for an unmappable one", () => {
  assert.deepStrictEqual(defaultCases(detailOf(PROBLEMS.noExamples)), [{ mode: "args", args: ["41"], raw: "41", expected: "" }]);
  assert.deepStrictEqual(defaultCases(detailOf(PROBLEMS.hiddenArgument)), [
    { mode: "args", args: ["", "", ""], raw: "", expected: "5", display: "n = 3, arr[] = [4, 5, 6]" }
  ]);
});

test("defaultCases: old details without an input format, and nothing at all", () => {
  const old = { samples: [{ input: "n = 5, m = 2", output: "1" }] };
  assert.deepStrictEqual(defaultCases(old), [{ mode: "raw", args: [], raw: "5 2", expected: "1", display: "n = 5, m = 2" }]);
  assert.deepStrictEqual(defaultCases(undefined), [{ mode: "raw", args: [], raw: "", expected: "", custom: true }]);
});

test("caseToRunnable: arguments become judge stdin, raw goes through, blank arguments are not runnable", () => {
  const countBelow = detailOf(PROBLEMS.countBelow);
  assert.deepStrictEqual(caseToRunnable(countBelow, { mode: "args", args: ["5", "[1, 9]"], expected: "1" }), {
    stdin: "5\n1 9",
    exact: true,
    input: "limit = 5\narr[] = [1, 9]",
    output: "1"
  });
  assert.strictEqual(caseToRunnable(countBelow, { mode: "args", args: ["", " "], expected: "1" }).stdin, undefined);
  assert.deepStrictEqual(caseToRunnable(countBelow, { mode: "raw", raw: "7\n1", expected: "" }), { stdin: "7\n1", input: "7\n1", output: "" });
});

test("caseToRunnable: an example whose only argument is the empty string is runnable", () => {
  const swapCase = detailOf(PROBLEMS.swapCase);
  assert.strictEqual(caseToRunnable(swapCase, { mode: "args", args: [""], expected: '""', display: 's = ""' }).stdin, "");
  assert.strictEqual(caseToRunnable(swapCase, { mode: "args", args: [""], expected: "", custom: true }).stdin, undefined, "a blank new case is not");
});

let app;
let panel;
const savedCases = (problem = scaledSum) => getCases({ context: app.context }, problem);
const isStored = () => Boolean(app.context.globalState.get(KEY, {})[scaledSum.id]);

test("opening the problem shows its cases", async () => {
  serveFixtures();
  app = await startExtension({ topics: { Mathematics: [summaryOf(PROBLEMS.scaledSum)] } });
  await app.run("openProblem", summaryOf(PROBLEMS.scaledSum));
  panel = app.panel(PROBLEMS.scaledSum);
  const page = createWebview(panel.webview.html);
  page.run(page.$("script").textContent);
  assert.deepStrictEqual(page.$$("#tc-root textarea").map((a) => a.value), ["3", "4", "15"]);
});

test("cases:save persists cleaned-up cases, which getCases and a re-opened panel use", async () => {
  const cases = [{ mode: "args", args: ["7", 8, "extra"], raw: null, expected: "63", custom: true, junk: 1 }];
  panel.__receive({ type: "cases:save", cases });
  const saved = [{ mode: "args", args: ["7", "8"], raw: "", expected: "63", display: "", custom: true }];
  assert.deepStrictEqual(savedCases(), saved);
  await app.run("openProblem", summaryOf(PROBLEMS.scaledSum));
  assert.ok(panel.webview.html.includes('"args":["7","8"]'));
});

test("cases:save keeps at most 30 cases and an empty list means the examples", () => {
  panel.__receive({ type: "cases:save", cases: Array.from({ length: 40 }, () => ({ mode: "raw", raw: "1" })) });
  assert.strictEqual(savedCases().length, 30);
  panel.__receive({ type: "cases:save", cases: [] });
  assert.strictEqual(isStored(), false);
  assert.deepStrictEqual(savedCases(), defaultCases(scaledSum));
});

test("cases:toRaw answers with the judge's stdin for the given arguments", async () => {
  const answer = await app.ask(panel, { type: "cases:toRaw", index: 1, args: ["9", " 10 "] }, "cases:rawValue");
  assert.deepStrictEqual(answer, { type: "cases:rawValue", index: 1, raw: "9\n10" });
});

test("cases:reset forgets the saved cases and sends the examples back", async () => {
  panel.__receive({ type: "cases:save", cases: [{ mode: "raw", raw: "1", expected: "2" }] });
  const answer = await app.ask(panel, { type: "cases:reset" }, "cases:set");
  assert.deepStrictEqual(answer.cases, defaultCases(scaledSum));
  assert.deepStrictEqual(answer.labels, ["a", "b"]);
  assert.strictEqual(isStored(), false);
});

test("cases saved against an older detail: the examples are fresh again, the user's own cases stay", () => {
  const own = { mode: "args", args: ["1", "1"], raw: "", expected: "2", display: "", custom: true };
  panel.__receive({ type: "cases:save", cases: [{ ...defaultCases(scaledSum)[0], expected: "stale" }, own] });
  assert.deepStrictEqual(savedCases({ ...scaledSum, apiVersion: 9999 }), [...defaultCases(scaledSum), own]);
});

test("cases:run saves, announces, runs only the chosen cases and reports under their indices", async () => {
  skipIfMissing("python3");
  const { ask } = app;
  panel.__receive({ type: "pickLanguage", language: "python" });
  await waitFor(() => app.activeFile().endsWith(".py"), "the Python file");
  fs.writeFileSync(app.activeFile(), solvedTemplate(scaledSum, "python", "return a * b + a"));
  const from = panel.posted.length;
  const cases = [...defaultCases(scaledSum), { mode: "args", args: ["5", "5"], raw: "", expected: "31", custom: true }];
  const answer = await ask(panel, { type: "cases:run", cases, indices: [0, 2, 99, "1"] }, "cases:result");
  assert.deepStrictEqual(panel.posted.slice(from).find((m) => m.type === "cases:running").indices, [0, 2]);
  assert.deepStrictEqual(answer.indices, [0, 2]);
  assert.deepStrictEqual(answer.report.results.map((r) => [r.passed, r.actualOutput]), [[true, "15"], [false, "30"]]);
  assert.strictEqual(savedCases().length, 3);
});

test("passing only some of the cases does not mark the problem solved", async () => {
  skipIfMissing("python3");
  await app.ask(panel, { type: "cases:run", cases: defaultCases(scaledSum), indices: [0] }, "cases:result");
  await wait(50);
  assert.strictEqual(app.readStorage("gfg-practice-progress.json")[scaledSum.id].status, "attempted");
});

test("runCustom, the message of the previous panel version, still works", async () => {
  skipIfMissing("python3");
  const answer = await app.ask(panel, { type: "runCustom", input: "1\n1", expected: "2" }, "cases:result");
  assert.deepStrictEqual(answer.report.results.map((r) => r.passed), [true]);
});

test("a corrupt saved value falls back to the examples", () => {
  for (const garbage of ["text", 5, [], {}, { cases: "text" }, null]) {
    void app.context.globalState.update(KEY, { [scaledSum.id]: garbage });
    assert.deepStrictEqual(savedCases(), defaultCases(scaledSum), JSON.stringify(garbage));
  }
  assert.strictEqual(vscode.__state.messages.filter((m) => m.kind === "error").length, 0);
});
