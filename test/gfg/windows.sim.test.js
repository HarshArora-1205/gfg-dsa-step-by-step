"use strict";
/**
 * SIMULATION, not an execution on Windows: process.platform, path, os, the
 * environment, the file system and child_process.spawn are replaced (see
 * support/win32.js). No compiler runs; the tests check what the extension
 * would start, and how it handles what Windows would answer.
 */
const assert = require("assert");
const { vscode, out, detailOf, solvedTemplate, solve, PROBLEMS } = require("./support");
const { test, knownBug } = require("../support/harness");
const sim = require("../support/win32").install();

const { getLanguageConfig } = out("runner/languageConfig.js");
const { runCases, hasDriver, readsTestCount } = out("runner/codeRunner.js");
const files = out("runner/solutionFiles.js");
const { OpenSolutionsRegistry } = out("runner/openSolutionsRegistry.js");
const { tryRegisterOpenFile } = out("commands.js");
const { findChromeExecutable } = out("scraper/browserManager.js");

const TEMP = "C:\\Users\\Me\\AppData\\Local\\Temp\\";
const FOLDER = "C:\\Users\\Me\\My Practice\\gfg\\Mathematics\\Easy\\scaled-sum-9001";
const scaledSum = detailOf(PROBLEMS.scaledSum);
const crlf = (text) => text.replace(/\r?\n/g, "\r\n");
const CASE = [{ stdin: "3\r\n4\r\n", output: "15" }];

/** Runs one case with `answer` as the program's behaviour; returns the report and the recorded processes. */
async function runSimulated(name, source, language, answer, detail = scaledSum) {
  const file = `${FOLDER}\\${name}`;
  sim.disk.write(file, source);
  sim.spawned.length = 0;
  sim.onSpawn = (call) => (/g\+\+|gcc|javac/.test(call.command) ? {} : typeof answer === "function" ? answer(call) : answer);
  const report = await runCases(file, language, detail, CASE);
  for (const call of sim.spawned) assert.ok(!call.options.shell, "never through a shell");
  return { file, report, calls: sim.spawned.slice(), result: report.results[0] };
}

test("[win32-sim] compiler discovery: PATH by default, then the known MinGW and MSYS2 folders", () => {
  const command = (language) => getLanguageConfig(language).compile("C:\\a.cpp", "C:\\out").command;
  assert.deepStrictEqual([command("cpp"), command("c")], ["g++", "gcc"]);
  sim.disk.write("C:\\msys64\\mingw64\\bin\\g++.exe", "");
  assert.strictEqual(command("cpp"), "C:\\msys64\\mingw64\\bin\\g++.exe");
  sim.disk.write("C:\\msys64\\ucrt64\\bin\\g++.exe", "");
  assert.strictEqual(command("cpp"), "C:\\msys64\\ucrt64\\bin\\g++.exe");
  sim.disk.write("C:\\MinGW\\bin\\g++.exe", "");
  assert.strictEqual(command("cpp"), "C:\\MinGW\\bin\\g++.exe");
  assert.strictEqual(command("c"), "gcc", "gcc is looked up on its own");
  vscode.__state.config["gfgPractice.compilerPaths"] = { cpp: "D:\\tools\\g++.exe" };
  assert.strictEqual(command("cpp"), "D:\\tools\\g++.exe");
  delete vscode.__state.config["gfgPractice.compilerPaths"];
});

test("[win32-sim] compiled programs are called solution.exe", () => {
  for (const language of ["cpp", "c"]) {
    const config = getLanguageConfig(language);
    const { outputPath, args } = config.compile("C:\\src\\a.cpp", "C:\\out dir");
    assert.strictEqual(outputPath, "C:\\out dir\\solution.exe");
    assert.ok(args.includes(outputPath));
    assert.deepStrictEqual(config.run("C:\\src\\a.cpp", outputPath), { command: outputPath, args: [] });
  }
});

test("[win32-sim] C++ template: source path with spaces is one argument, CRLF output passes", async () => {
  const source = crlf(solvedTemplate(scaledSum, "cpp", "return a * b + a;"));
  const { file, calls, result } = await runSimulated("scaled-sum-9001.cpp", source, "cpp", { stdout: "15\r\n~\r\n" });
  const exe = calls[1].command;
  assert.ok(exe.startsWith(`${TEMP}gfg-practice-`) && exe.endsWith("\\solution.exe"), exe);
  assert.deepStrictEqual(calls[0].args, ["-O2", "-std=c++17", file, "-o", exe]);
  assert.strictEqual(calls[1].stdin, "1\n3\n4\n");
  assert.deepStrictEqual([result.passed, result.actualOutput], [true, "15"]);
});

test("[win32-sim] C++ code-only CRLF file is compiled inside the driver", async () => {
  const { calls, result } = await runSimulated("only.cpp", crlf(solve(PROBLEMS.scaledSum, "cpp", "return a * b + a;")), "cpp", { stdout: "15\r\n" });
  const source = calls[0].args[2];
  assert.ok(source.startsWith(TEMP) && source.endsWith("\\gfg-harness.cpp"), source);
  assert.strictEqual(result.passed, true);
});

test("[win32-sim] Java: Solution.java in the temp folder, classes next to it, driver class started", async () => {
  const { calls, result } = await runSimulated("Solution.java", crlf(solvedTemplate(scaledSum, "java", "return a * b + a;")), "java", { stdout: "15\r\n~\r\n" });
  const [compile, run] = calls;
  const dir = compile.args[3];
  assert.deepStrictEqual([compile.command, compile.args], ["javac", ["-encoding", "UTF-8", "-d", dir, `${dir}\\Solution.java`]]);
  assert.deepStrictEqual([run.command, run.args], ["java", ["-cp", dir, "GFG"]]);
  assert.strictEqual(result.passed, true);
});

test("[win32-sim] a crash is reported with its exit code", async () => {
  const { result } = await runSimulated("crash.cpp", solvedTemplate(scaledSum, "cpp", "return 1;"), "cpp", { code: 0xc0000005 });
  assert.match(result.errorOutput, /^Runtime error \(exit code 3221225477\)/);
});

test("[win32-sim] time limit: the process tree is killed and reported as timed out", async () => {
  const realSetTimeout = global.setTimeout;
  global.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, ms / 100, ...args);
  try {
    const { calls, result } = await runSimulated("loop.cpp", solvedTemplate(scaledSum, "cpp", "for (;;);"), "cpp", { hang: true });
    const [, program, killer] = calls;
    assert.ok(!program.options.detached, "a detached process would open a console window");
    assert.strictEqual(killer.command, "taskkill");
    assert.deepStrictEqual(killer.args, ["/pid", "1002", "/T", "/F"], "the whole process tree of the program");
    assert.deepStrictEqual([result.timedOut, result.passed], [true, false]);
  } finally {
    global.setTimeout = realSetTimeout;
  }
});

test("[win32-sim] Python and JavaScript: interpreter paths from the settings are used", async () => {
  vscode.__state.config["gfgPractice.compilerPaths"] = { python: "C:\\Program Files\\Python\\python.exe" };
  const { file, calls } = await runSimulated("a b.py", solvedTemplate(scaledSum, "python", "return a * b + a"), "python", { stdout: "15\r\n" });
  delete vscode.__state.config["gfgPractice.compilerPaths"];
  assert.deepStrictEqual([calls[0].command, calls[0].args], ["C:\\Program Files\\Python\\python.exe", [file]]);
});

test("[win32-sim] Python runs on a standard Windows install, which has python.exe but no python3.exe", async () => {
  const missing = Object.assign(new Error("spawn python3 ENOENT"), { code: "ENOENT" });
  const { report } = await runSimulated("std.py", solvedTemplate(scaledSum, "python", "return a * b + a"), "python", (call) =>
    call.command === "python3" ? { error: missing } : { stdout: "15\r\n" }
  );
  assert.strictEqual(report.compileError, undefined);
  assert.strictEqual(report.results[0].passed, true);
});

test("[win32-sim] a compiler found outside PATH gets its own folder on PATH, for its DLLs and the program's", async () => {
  const { calls } = await runSimulated("dll.cpp", solvedTemplate(scaledSum, "cpp", "return 1;"), "cpp", { stdout: "15" });
  assert.strictEqual(calls[0].command, "C:\\MinGW\\bin\\g++.exe");
  for (const call of calls) assert.ok(call.options.env.PATH.startsWith("C:\\MinGW\\bin;C:\\Windows\\System32;"), call.options.env.PATH);
});

test("[win32-sim] CRLF sources: driver, test count, extraction and composition work as with LF", () => {
  for (const language of ["cpp", "java", "python", "javascript"]) {
    const template = solvedTemplate(scaledSum, language, "return 1");
    assert.strictEqual(hasDriver(crlf(template), language), true, language);
    assert.strictEqual(readsTestCount(crlf(template), language), readsTestCount(template, language), language);
    assert.strictEqual(files.extractSubmissionCode(crlf(template), language, scaledSum), files.extractSubmissionCode(template, language, scaledSum));
    const [driver, code] = [scaledSum.testHarness[language], scaledSum.starterCode[language]];
    assert.strictEqual(files.composeWithHarness(crlf(driver), crlf(code), language, {}), files.composeWithHarness(driver, code, language, {}));
  }
});

/** Creates the solution file and returns [the path the extension stored, the path VS Code reports for it]. */
async function createAndOpen(workspaceFolder) {
  vscode.workspace.workspaceFolders = workspaceFolder && [{ uri: vscode.Uri.file(workspaceFolder) }];
  vscode.__state.config["gfgPractice.workspaceStorageFolder"] = "gfg";
  const stored = await files.ensureSolutionFile(scaledSum, "cpp");
  return [stored, (await vscode.workspace.openTextDocument(stored)).uri.fsPath];
}
const depsFor = (registry) => ({
  registry,
  cache: { getProblemDetail: (id) => (id === scaledSum.id ? scaledSum : undefined), findLoadedProblemSummary: () => undefined }
});

test("[win32-sim] in a workspace the stored path is the one VS Code reports", async () => {
  const [stored, reported] = await createAndOpen("C:\\Users\\Me\\ws");
  assert.strictEqual(stored, "c:\\Users\\Me\\ws\\gfg\\Mathematics\\Easy\\scaled-sum-9001\\scaled-sum-9001.cpp");
  assert.strictEqual(reported, stored);
});

test("[win32-sim] without a workspace the drive letter differs (C: / c:); the file is still recognised", async () => {
  const [stored, reported] = await createAndOpen(undefined);
  assert.strictEqual(stored[0] + reported[0], "Cc");
  const registry = new OpenSolutionsRegistry();
  registry.register({ problem: scaledSum, language: "cpp", filePath: stored });
  assert.strictEqual(registry.lookup(reported), undefined, "the map itself is case-sensitive");
  assert.strictEqual(tryRegisterOpenFile(depsFor(registry), reported).problem, scaledSum, "recovered through the folder name");
});

test("[win32-sim] an upper-case extension is recognised", () => {
  const entry = tryRegisterOpenFile(depsFor(new OpenSolutionsRegistry()), `${FOLDER}\\SCALED-SUM-9001.CPP`);
  assert.strictEqual(entry.language, "cpp");
});

test("[win32-sim] a solution opened through a path in another letter case is recognised",
  () => {
    const entry = tryRegisterOpenFile(depsFor(new OpenSolutionsRegistry()), "C:\\USERS\\ME\\GFG\\MATHEMATICS\\EASY\\SCALED-SUM-9001\\SCALED-SUM-9001.CPP");
    assert.ok(entry, "Run and Open on GfG are missing for this file");
  }
);

test("[win32-sim] browser lookup expands %ProgramFiles% and %LocalAppData%", () => {
  assert.throws(() => findChromeExecutable(), /could not find an installed/);
  const chrome = "C:\\Users\\Me\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe";
  sim.disk.write(chrome, "");
  assert.strictEqual(findChromeExecutable(), chrome);
  const brave = "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe";
  sim.disk.api.rmSync(chrome);
  sim.disk.write(brave, "");
  assert.strictEqual(findChromeExecutable(), brave);
});
