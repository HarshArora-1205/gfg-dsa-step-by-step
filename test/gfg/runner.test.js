"use strict";
/** out/runner/codeRunner.js with real compilers and interpreters. A missing tool is a SKIP. */
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { vscode, out, detailOf, solvedTemplate, solve, siteLanguage, PROBLEMS, drivers } = require("./support");
const { test, knownBug, skipIfMissing, tempDir, waitFor, hasTool } = require("../support/harness");
const { runCases, runAgainstSamples } = out("runner/codeRunner.js");
const { defaultCases, caseToRunnable } = out("commands.js");

const TOOLS = { cpp: ["g++"], c: ["gcc"], java: ["javac", "java"], python: ["python3"], javascript: ["node"] };
const EXTENSION = { cpp: "cpp", c: "c", java: "java", python: "py", javascript: "js" };
const RETURN_SUM = "return a * b + a;";
const COUNT = {
  cpp: "int n = 0; for (int x : arr) n += x < limit; return n;",
  java: "int n = 0; for (int x : arr) if (x < limit) n++; return n;",
  python: "return sum(x < limit for x in arr)",
  javascript: "return arr.filter((x) => x < limit).length;"
};
const scaledSum = detailOf(PROBLEMS.scaledSum);
const countBelow = detailOf(PROBLEMS.countBelow);
const otherDrivers = detailOf(PROBLEMS.otherDrivers);

function write(language, source, dir = tempDir("src")) {
  const file = path.join(dir, language === "java" ? "Solution.java" : `solution.${EXTENSION[language]}`);
  fs.writeFileSync(file, source);
  return file;
}

/** Runs `source` on the problem's examples and returns the report. */
const runSource = (language, source, detail) => runAgainstSamples(write(language, source), language, detail);

function assertAllPassed(report, count) {
  assert.strictEqual(report.compileError, undefined);
  const failed = report.results.filter((r) => !r.passed);
  assert.deepStrictEqual(failed, []);
  assert.strictEqual(report.results.length, count);
  assert.ok(report.results.every((r) => r.hasExpected && r.exitCode === 0 && r.durationMs >= 0));
}

for (const language of Object.keys(TOOLS)) {
  test(`${language}: a filled-in template passes, a code-only file runs through the driver, a wrong one fails`, async () => {
    skipIfMissing(...TOOLS[language]);
    const body = language === "python" ? "return a * b + a" : RETURN_SUM;
    assertAllPassed(await runSource(language, solvedTemplate(scaledSum, language, body), scaledSum), 2);
    assertAllPassed(await runSource(language, solve(PROBLEMS.scaledSum, siteLanguage(language), body), scaledSum), 2);

    const wrong = await runSource(language, solvedTemplate(scaledSum, language, body.replace("+ a", "- a")), scaledSum);
    assert.deepStrictEqual(wrong.results.map((r) => [r.passed, r.actualOutput, r.expectedOutput]), [[false, "9", "15"], [false, "-12", "-8"]]);
    assert.strictEqual(wrong.results[0].stdin, "1\n3\n4\n", "the test count is added for the driver");
  });
}

for (const language of Object.keys(COUNT)) {
  test(`${language}: integer + array through a driver without the marker`, async () => {
    skipIfMissing(...TOOLS[language]);
    assertAllPassed(await runSource(language, solvedTemplate(countBelow, language, COUNT[language]), countBelow), 2);
    assertAllPassed(await runSource(language, solve(PROBLEMS.countBelow, siteLanguage(language), COUNT[language]), countBelow), 2);
  });
}

test("python: string and matrix problems compare against the statement's notation", async () => {
  skipIfMissing("python3");
  const swapCase = detailOf(PROBLEMS.swapCase);
  const rowTotals = detailOf(PROBLEMS.rowTotals);
  assertAllPassed(await runSource("python", solvedTemplate(swapCase, "python", "return s.swapcase()"), swapCase), 1);
  assertAllPassed(await runSource("python", solvedTemplate(rowTotals, "python", "return [sum(r) for r in mat]"), rowTotals), 2);
});

const COMPILE_ERRORS = { cpp: "return undefined_name;", c: "return undefined_name;", java: "return undefinedName;" };
for (const [language, body] of Object.entries(COMPILE_ERRORS)) {
  test(`${language}: the compiler's message is surfaced with the user's file name`, async () => {
    skipIfMissing(...TOOLS[language]);
    const report = await runSource(language, solve(PROBLEMS.scaledSum, language, body), scaledSum);
    assert.deepStrictEqual(report.results, []);
    assert.match(report.compileError, /undefined_?name/i);
    assert.match(report.compileError, language === "java" ? /Solution\.java/ : /solution\.c/);
    assert.ok(!report.compileError.includes(os.tmpdir() + path.sep + "gfg-practice-"), "no temp path in the message");
  });
}

test("python: a syntax error is a runtime error with the traceback", async () => {
  skipIfMissing("python3");
  const report = await runSource("python", solvedTemplate(scaledSum, "python", "return (("), scaledSum);
  assert.match(report.results[0].errorOutput, /Runtime error \(exit code 1\)[\s\S]*SyntaxError/);
});

test("runtime errors: non-zero exit and a crash signal", async () => {
  skipIfMissing("g++", "python3");
  const raised = await runSource("python", solvedTemplate(scaledSum, "python", "raise ValueError('boom')"), scaledSum);
  assert.strictEqual(raised.results[0].passed, false);
  assert.match(raised.results[0].errorOutput, /^Runtime error \(exit code 1\)\n[\s\S]*boom/);
  const crashed = await runSource("cpp", solvedTemplate(scaledSum, "cpp", "raise(SIGSEGV); return 1;"), scaledSum);
  assert.strictEqual(crashed.results[0].passed, false);
  assert.match(crashed.results[0].errorOutput, /^Runtime error \(SIGSEGV\)/);
});

test("an empty last string argument is still a line of input; typed input loses its trailing blank lines", async () => {
  skipIfMissing("python3");
  const file = write("python", "a = input()\nb = input()\nprint(len(a) + len(b))\n");
  const built = await runCases(file, "python", undefined, [{ stdin: "abc\n", output: "3", exact: true }]);
  assert.deepStrictEqual([built.results[0].passed, built.results[0].errorOutput || ""], [true, ""]);
  const typed = await runCases(file, "python", undefined, [{ stdin: "abc\n\n\n", output: "3" }]);
  assert.strictEqual(typed.results[0].passed, false, "one line only: the second input() has nothing to read");
});

test("c: a program that uses the math library links", async () => {
  skipIfMissing("gcc");
  const source = "#include <stdio.h>\n#include <math.h>\nint main(void) { double x; scanf(\"%lf\", &x); printf(\"%.0f\\n\", pow(x, 1.5)); return 0; }\n";
  const report = await runCases(write("c", source), "c", undefined, [{ stdin: "4", output: "8" }]);
  assert.deepStrictEqual([report.compileError || "", report.results[0].passed], ["", true]);
});

test("a non-zero exit is a failure even when the output is right", async () => {
  skipIfMissing("python3");
  const report = await runCases(write("python", "import sys\nprint(5)\nsys.exit(3)\n"), "python", undefined, [{ stdin: "", output: "5" }]);
  assert.strictEqual(report.results[0].passed, false);
  assert.strictEqual(report.results[0].exitCode, 3);
});

test("an infinite loop is killed after the time limit and reported", async () => {
  skipIfMissing("python3");
  const started = Date.now();
  const report = await runCases(write("python", "while True: print('x')\n"), "python", undefined, [{ stdin: "", output: "1" }]);
  assert.ok(Date.now() - started < 15000);
  const [r] = report.results;
  assert.deepStrictEqual([r.timedOut, r.passed], [true, false]);
  assert.doesNotMatch(r.errorOutput || "", /Runtime error/, "reported as a time limit, not as a crash");
});

test("the time limit also ends a program whose child process keeps the output open", async () => {
  skipIfMissing("python3");
  const source = "import subprocess, sys\nsubprocess.run([sys.executable, '-c', 'import time; time.sleep(9)'])\n";
  const started = Date.now();
  const report = await runCases(write("python", source), "python", undefined, [{ stdin: "", output: "1" }]);
  const seconds = (Date.now() - started) / 1000;
  assert.strictEqual(report.results[0].timedOut, true);
  assert.ok(seconds < 7.5, `returned after ${seconds.toFixed(1)} s with a 5 s limit`);
});

test("no expected output: the program just runs, which is not a failure", async () => {
  skipIfMissing("python3");
  const file = write("python", solvedTemplate(scaledSum, "python", "return a * b + a"));
  const report = await runCases(file, "python", scaledSum, [{ stdin: "10\n2", output: "" }]);
  const [r] = report.results;
  assert.deepStrictEqual([r.hasExpected, r.passed, r.actualOutput], [false, true, "30"]);
});

test("a case without stdin is skipped, the others still run in order", async () => {
  skipIfMissing("python3");
  const file = write("python", solvedTemplate(scaledSum, "python", "return a * b + a"));
  const report = await runCases(file, "python", scaledSum, [{ stdin: undefined, input: "?", output: "1", label: "L" }, { stdin: "3\n4", output: "15" }]);
  assert.deepStrictEqual(report.results.map((r) => [r.sampleIndex, Boolean(r.skipped), r.passed]), [[0, true, false], [1, false, true]]);
  assert.match(report.results[0].errorOutput, /could not be converted/);
  const hidden = detailOf(PROBLEMS.hiddenArgument);
  assert.strictEqual(caseToRunnable(hidden, defaultCases(hidden)[0]).stdin, undefined, "how such a case arises");
});

test("spaces in the source path", async () => {
  for (const language of ["cpp", "java", "python", "javascript"]) {
    const body = language === "python" ? "return a * b + a" : RETURN_SUM;
    if (!TOOLS[language].every((tool) => hasTool(tool))) continue;
    const dir = path.join(tempDir("spaces"), "My Practice", "Bit Magic");
    fs.mkdirSync(dir, { recursive: true });
    assertAllPassed(await runAgainstSamples(write(language, solvedTemplate(scaledSum, language, body), dir), language, scaledSum), 2);
  }
});

test("CRLF source files, as a full template and as code only", async () => {
  skipIfMissing("g++", "python3");
  const crlf = (text) => text.replace(/\n/g, "\r\n");
  for (const [language, body] of [["cpp", RETURN_SUM], ["python", "return a * b + a"]]) {
    assertAllPassed(await runSource(language, crlf(solvedTemplate(scaledSum, language, body)), scaledSum), 2);
    assertAllPassed(await runSource(language, crlf(solve(PROBLEMS.scaledSum, siteLanguage(language), body)), scaledSum), 2);
  }
});

test("a problem whose driver reads no test count gets none", async () => {
  skipIfMissing("g++");
  const single = detailOf(PROBLEMS.singleRun);
  const template = await runSource("cpp", solvedTemplate(single, "cpp", "return n;"), single);
  assertAllPassed(template, 1);
  assert.strictEqual(template.results[0].stdin, "6\n");
  assertAllPassed(await runSource("cpp", solve(PROBLEMS.singleRun, "cpp", "return n;"), single), 1);
});

test("c# answers with a clear message instead of trying", async () => {
  const report = await runCases("/nowhere/Solution.cs", "csharp", scaledSum, [{ stdin: "1", output: "1" }]);
  assert.deepStrictEqual(report.results, []);
  assert.match(report.compileError, /cannot be run locally/);
});

test("nothing to run: no cases, or C++ without main and without a driver", async () => {
  assert.match((await runCases("/nowhere/x.cpp", "cpp", scaledSum, [])).compileError, /No test cases to run/);
  assert.match((await runAgainstSamples("/nowhere/x.cpp", "cpp", { samples: [] })).compileError, /No sample test cases/);
  const file = write("cpp", "class Solution {};\n");
  assert.match((await runCases(file, "cpp", { id: "x" }, [{ stdin: "1", output: "1" }])).compileError, /no main\(\)/);
});

test("a missing interpreter names the executable and the setting", async () => {
  vscode.__state.config["gfgPractice.compilerPaths"] = { python: "no-such-python-here" };
  const report = await runCases(write("python", "print(1)\n"), "python", undefined, [{ stdin: "", output: "1" }]);
  delete vscode.__state.config["gfgPractice.compilerPaths"];
  assert.match(report.compileError, /"no-such-python-here"[\s\S]*gfgPractice\.compilerPaths/);
});

test("the temporary build folder is removed", async () => {
  skipIfMissing("python3");
  await runCases(write("python", "print(1)\n"), "python", undefined, [{ stdin: "", output: "1" }]);
  await waitFor(() => !fs.readdirSync(os.tmpdir()).some((name) => name.startsWith("gfg-practice-")), "cleanup", 5000);
});

// ---------------------------------------------------------------------------
// Driver styles found on the site: a correct solution must pass in all of them
// ---------------------------------------------------------------------------

const PLUS_ONE = { javascript: "return n + 1;", java: "return n + 1;", python: "return n + 1" };

/** Runs the problem with another driver, as a full template and as a code-only file. */
async function assertDriverWorks(language, driver) {
  skipIfMissing(...TOOLS[language]);
  const detail = driver ? { ...otherDrivers, testHarness: { [language]: driver } } : otherDrivers;
  assertAllPassed(await runSource(language, solvedTemplate(detail, language, PLUS_ONE[language]), detail), 1);
  assertAllPassed(await runSource(language, solve(PROBLEMS.otherDrivers, siteLanguage(language), PLUS_ONE[language]), detail), 1);
}

test("javascript driver that loops with for (; i < t; i++)", () => assertDriverWorks("javascript"));
test("java driver that loops with for (g < t)", () => assertDriverWorks("java"));
test("java driver with a nested class above main", () => assertDriverWorks("java", drivers.javaNestedClass));
test("python driver that reads t from data[0]", () => assertDriverWorks("python"));
test("python driver without if __name__ == '__main__'", () => assertDriverWorks("python", drivers.pythonWithoutMainGuard));

test("while (n--) in the user's own code does not add a test count to a single-run problem", async () => {
  skipIfMissing("g++");
  const single = detailOf(PROBLEMS.singleRun);
  assertAllPassed(await runSource("cpp", solvedTemplate(single, "cpp", "int steps = 0; while (n--) steps++; return steps;"), single), 1);
});

test("a multi-byte character split between two output chunks is decoded correctly", async () => {
  skipIfMissing("python3");
  const source = "import sys, time\nw = sys.stdout.buffer\nw.write(b'\\xc3'); w.flush(); time.sleep(0.3); w.write(b'\\xa9')\n";
  const report = await runCases(write("python", source), "python", undefined, [{ stdin: "", output: "\u00e9" }]);
  assert.strictEqual(report.results[0].actualOutput, "\u00e9");
});
