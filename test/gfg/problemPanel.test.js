"use strict";
/** out/panels/problemPanel.js: the generated HTML, and its script executed under the fake DOM. */
const assert = require("assert");
const vm = require("vm");
const { vscode, out, detailOf, PROBLEMS } = require("./support");
const { ROOT, test } = require("../support/harness");
const { createWebview } = require("../support/dom");
const { ProblemPanelManager } = out("panels/problemPanel.js");
const { defaultCases } = out("commands.js");

const EVIL = `</script><script>alert("x")</script><img src=x onerror='alert(1)'> "quoted" & 'single' <!--`;

function show(detail, state = {}, language = "cpp") {
  const manager = new ProblemPanelManager(vscode.Uri.file(ROOT));
  manager.stateProvider = (problem) => ({
    cases: defaultCases(problem),
    labels: problem.inputFormat ? problem.inputFormat.labels : null,
    languages: problem.languages,
    ...state
  });
  const actions = [];
  manager.show(detail, language, (action) => actions.push(action));
  const panel = manager.panels.get(detail.id).panel;
  return { manager, panel, actions, html: panel.webview.html };
}

/** Parses the HTML, checks the nonce against the CSP like a browser would, and runs the script. */
function mount(html) {
  const page = createWebview(html);
  const csp = page.$("meta[http-equiv]").getAttribute("content");
  for (const script of page.$$("script")) {
    assert.ok(csp.includes(`script-src 'nonce-${script.getAttribute("nonce")}'`), "the nonce matches the CSP");
    page.run(script.textContent);
  }
  return page;
}

const hostile = () => ({
  ...detailOf(PROBLEMS.scaledSum),
  title: EVIL,
  tags: [EVIL, "Mathematics"],
  difficulty: EVIL,
  constraints: EVIL,
  expectedTimeComplexity: EVIL,
  descriptionHtml: "<p>statement</p>",
  apiVersion: undefined, // old details render their examples as separate blocks
  samples: [{ input: EVIL, output: EVIL, explanation: EVIL, args: [EVIL, EVIL], stdin: EVIL }],
  inputFormat: { labels: [EVIL, "b"], names: ["a", "b"], datatypes: ["STRING", "STRING"] },
  languages: [{ id: "cpp", label: EVIL }]
});

test("exactly one script, with a nonce that matches the CSP and changes every time", () => {
  const nonces = [1, 2].map(() => {
    const page = mount(show(detailOf(PROBLEMS.scaledSum)).html);
    assert.strictEqual(page.$$("script").length, 1);
    return page.$("script").getAttribute("nonce");
  });
  assert.match(nonces[0], /^[0-9a-f]{32}$/);
  assert.notStrictEqual(nonces[0], nonces[1]);
});

test("the CSP blocks everything by default and never allows inline scripts", () => {
  const csp = createWebview(show(detailOf(PROBLEMS.scaledSum)).html).$("meta[http-equiv]").getAttribute("content");
  assert.match(csp, /default-src 'none'/);
  assert.doesNotMatch(csp.match(/script-src[^;]*/)[0], /unsafe|\*|https?:/);
});

test("no inline event handlers", () => {
  for (const detail of [detailOf(PROBLEMS.scaledSum), hostile()]) {
    const page = createWebview(show(detail).html);
    const inline = page.$$("*").flatMap((el) => [...el.attributes.keys()]).filter((name) => /^on/i.test(name));
    assert.deepStrictEqual(inline, []);
  }
});

test("hostile title, tags, examples and labels stay text", () => {
  const page = mount(show(hostile()).html);
  assert.strictEqual(page.$$("script").length, 1);
  assert.strictEqual(page.$("img"), null);
  assert.strictEqual(page.$("h1").textContent, EVIL);
  assert.deepStrictEqual(page.$$(".tag").map((t) => t.textContent), [`#${EVIL}`, "#Mathematics"]);
  assert.strictEqual(page.$$(".sample pre").length, 3);
  for (const pre of page.$$(".sample pre")) assert.ok(pre.textContent.includes(EVIL));
  assert.strictEqual(page.$("#languageSelect option").textContent, EVIL);
  assert.strictEqual(page.$$("#tc-root textarea")[0].value, EVIL, "the value survives the trip through the script");
});

test("the script parses on its own", () => {
  for (const detail of [detailOf(PROBLEMS.rowTotals), detailOf(PROBLEMS.noExamples), hostile(), { id: "x", title: "Only a title" }]) {
    const script = createWebview(show(detail).html).$("script").textContent;
    assert.doesNotThrow(() => new vm.Script(script));
  }
});

test("content: statement, languages with the current one selected, a test-case tab per example", () => {
  const page = mount(show(detailOf(PROBLEMS.scaledSum), {}, "java").html);
  assert.match(page.$(".statement").textContent, /return a \* b \+ a/);
  assert.strictEqual(page.$$("#languageSelect option").length, 6);
  assert.strictEqual(page.$("#languageSelect").value, "java");
  assert.deepStrictEqual(page.$$(".tc-tab").map((t) => t.textContent), ["Case 1", "Case 2", "+"]);
  assert.strictEqual(page.$$(".sample").length, 0, "API details show the examples in the statement only");
});

test("initial state and state messages: status badge, solved button, star", () => {
  const page = mount(show(detailOf(PROBLEMS.scaledSum), { status: "attempted", favorite: false }).html);
  assert.strictEqual(page.$("#statusBadge").textContent, "Attempted");
  assert.strictEqual(page.$("#starBtn").textContent, "☆");
  page.send({ type: "state", status: "solved", favorite: true });
  assert.strictEqual(page.$("#statusBadge").textContent, "Solved");
  assert.ok(page.$("#statusBadge").className.includes("status-solved"));
  assert.match(page.$("#solvedBtn").textContent, /Mark as unsolved/);
  assert.strictEqual(page.$("#starBtn").textContent, "★");
  page.send({ type: "state", favorite: false });
  assert.strictEqual(page.$("#statusBadge").textContent, "Solved", "a partial state changes only what it names");
  assert.strictEqual(page.$("#starBtn").textContent, "☆");
});

test("tick messages update the timer badge", () => {
  const page = mount(show(detailOf(PROBLEMS.scaledSum), { seconds: 65, timerRunning: true }).html);
  const badge = page.$("#timerBadge");
  assert.strictEqual(badge.textContent, "⏱ 01:05");
  assert.strictEqual(badge.hidden, false);
  page.send({ type: "tick", seconds: 3725, running: false, timerEnabled: true });
  assert.strictEqual(badge.textContent, "⏸ 1:02:05");
  assert.ok(badge.className.includes("paused"));
  page.send({ type: "tick", seconds: 3726, running: false, timerEnabled: false });
  assert.strictEqual(badge.hidden, true);
});

test("buttons post the documented messages", () => {
  const page = mount(show(detailOf(PROBLEMS.scaledSum), { status: "unsolved" }).html);
  const clicks = { openBtn: "openInBrowser", solvedBtn: "markSolved", starBtn: "toggleFavorite", timerBadge: "toggleTimer", sessionBtn: "sessionMenu" };
  for (const [id, type] of Object.entries(clicks)) {
    page.$(`#${id}`).click();
    assert.deepStrictEqual(page.posted.pop(), { type }, id);
  }
  page.send({ type: "state", status: "solved" });
  page.$("#solvedBtn").click();
  assert.deepStrictEqual(page.posted.pop(), { type: "markUnsolved" });
  const select = page.$("#languageSelect");
  select.value = "python";
  select.dispatchEvent({ type: "change" });
  assert.deepStrictEqual(page.posted.pop(), { type: "pickLanguage", language: "python" });
});

test("the Run button runs what is on screen, including an edit that is not saved yet", () => {
  const page = mount(show(detailOf(PROBLEMS.scaledSum)).html);
  page.type(page.$$("#tc-root textarea")[2], "99");
  page.$("#runBtn").click();
  assert.strictEqual(page.posted.length, 1);
  assert.deepStrictEqual([page.posted[0].type, page.posted[0].indices, page.posted[0].cases[0].expected], ["cases:run", [0, 1], "99"]);
});

test("manager: one panel per problem, re-used on show and forgotten on dispose", () => {
  const detail = detailOf(PROBLEMS.scaledSum);
  const { manager, panel, actions } = show(detail);
  const before = vscode.__state.panels.length;
  manager.show(detail, "java", (action) => actions.push(["second", action]));
  assert.strictEqual(vscode.__state.panels.length, before);
  assert.strictEqual(panel.revealed, 1);
  assert.match(panel.webview.html, /<option value="java" selected>/);
  panel.__receive({ type: "run" });
  panel.__receive({ type: "cases:reset" });
  panel.__receive({ nonsense: true });
  assert.deepStrictEqual(actions, [["second", "run"], ["second", { type: "cases:reset" }]]);
  panel.dispose();
  assert.strictEqual(manager.isOpen(detail.id), false);
  manager.postRunning(detail.id, [0]); // must not throw for a closed panel
});
