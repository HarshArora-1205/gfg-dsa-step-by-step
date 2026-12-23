"use strict";
/** Favourites in out/progress/progressStore.js and out/tree/problemTreeProvider.js. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { vscode, out, summaryOf, PROBLEMS } = require("./support");
const { test, tempDir } = require("../support/harness");
const { ProgressStore } = out("progress/progressStore.js");
const { CacheStore } = out("cache/cacheStore.js");
const { ProblemTreeProvider, FavoritesTreeItem } = out("tree/problemTreeProvider.js");

const first = summaryOf(PROBLEMS.scaledSum);
const second = summaryOf(PROBLEMS.countBelow);

async function openStore(savedText, context = vscode.makeContext(tempDir("progress"))) {
  const file = path.join(context.globalStorageUri.fsPath, "gfg-practice-progress.json");
  if (savedText !== undefined) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, savedText);
  }
  const store = new ProgressStore(context);
  await store.load();
  return { store, context, file };
}

async function openTree(store, context, topics) {
  const cache = new CacheStore(context);
  await cache.load();
  await cache.setTopics(Object.entries(topics).map(([name, rows]) => ({ name, problemCount: rows ? rows.length : 5 })));
  for (const [name, rows] of Object.entries(topics)) if (rows) await cache.setProblemsForTopic(name, rows);
  const tree = new ProblemTreeProvider(cache, store);
  const childrenOf = async (label) => tree.getChildren((await tree.getChildren()).find((item) => String(item.label).includes(label)));
  return { tree, childrenOf };
}

test("setFavorite / isFavorite / favorites, in the order they were added, kept on disk", async () => {
  const { store, context } = await openStore();
  assert.strictEqual(store.isFavorite(first.id), false);
  await store.setFavorite(second, true);
  await new Promise((resolve) => setTimeout(resolve, 5));
  await store.setFavorite(first, true);
  assert.strictEqual(store.isFavorite(first.id), true);
  const { store: reloaded } = await openStore(undefined, context);
  assert.deepStrictEqual(reloaded.favorites(), [second, first].map(({ accuracyPercent, ...rest }) => rest));
  await reloaded.setFavorite(second, false);
  assert.deepStrictEqual(reloaded.favorites().map((f) => f.id), [first.id]);
});

test("a progress file from before favourites loads with every status intact", async () => {
  const old = {
    a: { problemId: "a", status: "solved", markedSolvedAt: 1, lastLanguage: "cpp" },
    b: { problemId: "b", status: "attempted", lastRunAt: 2 }
  };
  const { store, file } = await openStore(JSON.stringify(old));
  assert.deepStrictEqual(store.favorites(), []);
  assert.deepStrictEqual([store.getStatus("a"), store.getStatus("b"), store.getStatus("c")], ["solved", "attempted", "unsolved"]);
  await store.setFavorite({ id: "a", title: "A" }, true);
  await store.setFavorite({ id: "a", title: "A" }, false);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, "utf8")), old, "starring and unstarring leaves no trace");
});

test("status and favourite do not disturb each other", async () => {
  const { store } = await openStore();
  await store.markSolved(first.id);
  await store.setFavorite(first, true);
  assert.strictEqual(store.getStatus(first.id), "solved");
  await store.recordAttempt(first.id, "java");
  assert.strictEqual(store.getStatus(first.id), "solved", "running again does not un-solve");
  await store.markUnsolved(first.id);
  assert.deepStrictEqual([store.getStatus(first.id), store.isFavorite(first.id)], ["attempted", true]);
  await store.setFavorite(first, false);
  assert.strictEqual(store.get(first.id).lastLanguage, "java");
  await store.setFavorite({ id: "never-seen" }, false);
  assert.ok(!("never-seen" in store.allEntries()), "un-starring an unknown problem adds nothing");
});

test("a damaged progress file starts empty instead of failing", async () => {
  const { store } = await openStore("{ not json");
  assert.deepStrictEqual(store.favorites(), []);
});

test("tree: Favourites is the first root node and counts its entries", async () => {
  const { store, context } = await openStore();
  const { tree, childrenOf } = await openTree(store, context, { Mathematics: [first] });
  let roots = await tree.getChildren();
  assert.ok(roots[0] instanceof FavoritesTreeItem);
  assert.match(roots[0].description, /star a problem/);
  assert.match((await childrenOf("Favourites"))[0].label, /No favourites yet/);
  await store.setFavorite(first, true);
  roots = await tree.getChildren();
  assert.strictEqual(roots[0].description, "1");
  assert.strictEqual(roots[0].id, "favorites-root");
});

test("tree: a starred row has the star and problemFavorite, others stay as they were", async () => {
  const { store, context } = await openStore();
  const { tree, childrenOf } = await openTree(store, context, { Mathematics: [first, { ...second, difficulty: "Easy" }] });
  await store.setFavorite(first, true);
  await store.markSolved(first.id);
  const [easy] = await childrenOf("Mathematics");
  const [starred, plain] = await tree.getChildren(easy);
  assert.deepStrictEqual([starred.contextValue, starred.description], ["problemFavorite", "★ Easy · 61.2%"]);
  assert.strictEqual(starred.iconPath.id, "check");
  assert.deepStrictEqual([plain.contextValue, plain.description], ["problem", "Easy · 61.2%"]);
});

test("tree: a favourite is listed and can be opened although its topic was never loaded", async () => {
  const { store, context } = await openStore();
  const { childrenOf } = await openTree(store, context, { Mathematics: [first], Arrays: null });
  await store.setFavorite(second, true);
  const [row] = await childrenOf("Favourites");
  assert.deepStrictEqual([row.label, row.id, row.contextValue], [second.title, `favorite:${second.id}`, "problemFavorite"]);
  assert.strictEqual(row.command.command, "gfgPractice.openProblem");
  assert.deepStrictEqual(row.command.arguments[0], { id: second.id, title: second.title, url: second.url, difficulty: "Medium", tags: ["Arrays"] });
});

test("tree: refreshes when a star changes", async () => {
  const { store, context } = await openStore();
  const { tree } = await openTree(store, context, { Mathematics: [first] });
  let refreshes = 0;
  tree.onDidChangeTreeData(() => (refreshes += 1));
  await store.setFavorite(first, true);
  assert.strictEqual(refreshes, 1);
});
