"use strict";
/** Helpers shared by the GfG test files. */
const fs = require("fs");
const path = require("path");
const { vscode } = require("../support/register");
const { ROOT, tempDir, waitFor } = require("../support/harness");
const fixtures = require("./fixtures");

const out = (file) => require(path.join(ROOT, "out", file));
const SITE_LANGUAGE = { python: "python3" };
const siteLanguage = (language) => SITE_LANGUAGE[language] || language;

/** The detail object the extension builds from a fixture. */
function detailOf(fixture, sanitize) {
  const { slug } = fixture.results;
  return out("scraper/gfgApi.js").buildDetailFromApiResult(JSON.parse(JSON.stringify(fixture.results)), slug, null, sanitize);
}

/** The template file for a problem with the starter's placeholder replaced by `body`. */
function solvedTemplate(detail, language, body) {
  return out("runner/solutionFiles.js").buildTemplate(detail, language).replace(/(\/\/|#) code here/, body);
}

/** A fetch() that serves the fixtures the way the practice API does; everything else is a 404. */
function serveFixtures(problems = fixtures.PROBLEMS) {
  const requests = [];
  const bySlug = new Map(Object.values(problems).map((p) => [p.results.slug, p]));
  global.fetch = async (url) => {
    requests.push(String(url));
    const match = /^https:\/\/practiceapi\.geeksforgeeks\.org\/api\/vr\/problems\/([^/?]+)\/$/.exec(String(url));
    const body = match && bySlug.get(decodeURIComponent(match[1]));
    return {
      ok: Boolean(body),
      status: body ? 200 : 404,
      json: async () => JSON.parse(JSON.stringify(body || {})),
      text: async () => ""
    };
  };
  return requests;
}

/** The row the sidebar has for a fixture before its details are loaded. */
function summaryOf(fixture, over) {
  const { slug, problem_name: title, difficulty, tags } = fixture.results;
  return { id: slug, title, url: `https://www.geeksforgeeks.org/problems/${slug}/1`, difficulty, tags: [tags.topic_tags[0]], accuracyPercent: 61.2, ...over };
}

const FOLDER = "gfg";

/**
 * Activates the whole extension with a temporary workspace and storage.
 * `topics` maps a topic name to the problem rows already loaded for it.
 */
async function startExtension({ topics = {}, details = [], progress = {}, files = {}, config = {} } = {}) {
  const workspace = tempDir("workspace");
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(workspace, name)), { recursive: true });
    fs.writeFileSync(path.join(workspace, name), content);
  }
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(workspace), name: "ws", index: 0 }];
  Object.assign(vscode.__state.config, { "gfgPractice.workspaceStorageFolder": FOLDER }, config);

  const context = vscode.makeContext(tempDir("context"), ROOT);
  const storage = context.globalStorageUri.fsPath;
  const fetchedAt = Date.now();
  const cache = {
    version: 3,
    topics: { fetchedAt, items: Object.entries(topics).map(([name, rows]) => ({ name, problemCount: rows.length })) },
    problemsByTopic: Object.fromEntries(Object.entries(topics).map(([name, items]) => [name, { fetchedAt, items }])),
    problemDetails: Object.fromEntries(details.map((d) => [d.id, d]))
  };
  fs.mkdirSync(storage, { recursive: true });
  fs.writeFileSync(path.join(storage, "gfg-practice-cache.json"), JSON.stringify(cache));
  fs.writeFileSync(path.join(storage, "gfg-practice-progress.json"), JSON.stringify(progress));

  const extension = out("extension.js");
  await extension.activate(context);
  const { state, tracker } = { state: vscode.__state, tracker: context.subscriptions.find((s) => s.constructor.name === "PracticeTracker") };
  return {
    context,
    storage,
    state,
    tracker,
    extension,
    folder: path.join(workspace, FOLDER),
    run: (name, ...args) => vscode.commands.executeCommand(`gfgPractice.${name}`, ...args),
    tree: state.treeViews.find((t) => t.id === "gfgPracticeProblems").options.treeDataProvider,
    panel: (fixture) => state.panels.filter((p) => p.title === fixture.results.problem_name).pop(),
    activeFile: () => vscode.window.activeTextEditor.document.uri.fsPath,
    /** Sends a message as the webview and waits for the extension's answer of the given type. */
    async ask(panel, message, answerType) {
      const from = panel.posted.length;
      panel.__receive(message);
      return waitFor(() => panel.posted.slice(from).find((m) => m.type === answerType), `"${answerType}" after "${message.type}"`);
    },
    readStorage: (name) => JSON.parse(fs.readFileSync(path.join(storage, name), "utf8"))
  };
}

module.exports = { vscode, out, siteLanguage, detailOf, summaryOf, solvedTemplate, serveFixtures, startExtension, ...fixtures };
