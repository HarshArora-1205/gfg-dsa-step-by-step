"use strict";
/** out/runner/codeRunner.js without running anything: output comparison and driver detection. */
const assert = require("assert");
const fs = require("fs");
const { out, PROBLEMS } = require("./support");
const { test, skip } = require("../support/harness");
const { outputsMatch, cleanProgramOutput, hasDriver, readsTestCount, legacyDisplayToStdin } = out("runner/codeRunner.js");

const SAME = [
  ["15", "15", "identical"],
  ["  15 \n\n", "15", "surrounding whitespace"],
  ["1 2\r\n3\r\n", "1 2\n3", "CRLF output"],
  ["15\n~\n", "15", "separator line"],
  ["1 2 3", "[1, 2, 3]", "brackets and commas"],
  ["1 2\n3 4", "[[1, 2], [3, 4]]", "matrix"],
  ["1", "true", "true printed as 1"],
  ["False", "0", "false in another spelling"],
  ["aB", '"aB"', "quoted string"],
  ["0.3333333", "0.33333334", "floats within 1e-6"],
  ["2.50000", "2.5", "trailing zeros"],
  ["3.0", "3", "float against integer"],
  ["", "[]", "empty list"],
  ["1 2 3 4", "[[1, 2], [3, 4]]", "matrix printed on one line"]
];
const DIFFERENT = [
  ["16", "15", "another number"],
  ["1 2", "[1, 2, 3]", "missing element"],
  ["3 2 1", "[1, 2, 3]", "another order"],
  ["0.3334", "0.3333", "floats beyond 1e-6"],
  ["12", "1 2", "digits joined"],
  ["ab", "AB", "letter case"],
  ["", "15", "no output"],
  ["1000001", "1000000", "large integers are compared exactly"],
  ["1 2 3\n4", "[[1, 2], [3, 4]]", "same numbers in other rows"]
];
for (const [actual, expected, why] of SAME) test(`outputsMatch accepts: ${why}`, () => assert.strictEqual(outputsMatch(actual, expected), true));
for (const [actual, expected, why] of DIFFERENT) test(`outputsMatch rejects: ${why}`, () => assert.strictEqual(outputsMatch(actual, expected), false));

test("cleanProgramOutput drops only lone ~ lines and normalises line ends", () => {
  assert.strictEqual(cleanProgramOutput("a ~ b \r\n ~ \r\n\r\nc\r\n~\r\n"), "a ~ b\n\nc");
  assert.strictEqual(cleanProgramOutput(undefined), "");
});

test("hasDriver: complete programs yes, bare solutions no", () => {
  const userFunctions = PROBLEMS.scaledSum.results.extra.initial_user_func;
  const local = { python3: "python" };
  for (const [site, { user_code: starter, initial_code: driver }] of Object.entries(userFunctions)) {
    assert.strictEqual(hasDriver(driver, local[site] || site), true, site);
    assert.strictEqual(hasDriver(starter, local[site] || site), false, site);
  }
});

test("readsTestCount: drivers that loop with while (t--) or read t by name", () => {
  const yes = {
    cpp: ["int t; cin >> t;", "while (t--) {", "while(tc-- > 0)", "while (--t >= 0)", "int T; cin>>T;", "int t = stoi(ts);"],
    c: ['scanf("%d", &t);'],
    java: ["while (t-- > 0) {", "while(testcases-->0){"],
    python: ["t = int(input())", "for _ in range(int(input())):", "t = int(sys.stdin.readline())"]
  };
  for (const [language, sources] of Object.entries(yes)) {
    for (const source of sources) assert.strictEqual(readsTestCount(source, language), true, source);
  }
  assert.strictEqual(readsTestCount("int n; cin >> n; for (int i = 0; i < n; i++) {}", "cpp"), false);
  assert.strictEqual(readsTestCount("n = int(input())", "python"), false);
  assert.strictEqual(readsTestCount(undefined, "cpp"), false);
});

test("readsTestCount: counted for-loops in Java and JavaScript, but not loops in the solution itself", () => {
  const { java, javascript } = PROBLEMS.otherDrivers.results.extra.initial_user_func;
  assert.strictEqual(readsTestCount(java.initial_code, "java"), true);
  assert.strictEqual(readsTestCount(javascript.initial_code, "javascript"), true);
  assert.strictEqual(readsTestCount("int f(int n) { while (n--) {} }\nint main() { int n; cin >> n; f(n); }", "cpp"), false);
  assert.strictEqual(readsTestCount("int t(int k) { while (t--) {} }\nint main() { int n; cin >> n; } // while (t--)", "cpp"), false);
});

test("legacyDisplayToStdin: names and brackets removed", () => {
  assert.strictEqual(legacyDisplayToStdin("n = 5, arr[] = [1, 2]"), "5 1 2");
});

test("compilers outside Windows: g++ and gcc from the PATH, without probing C:\\ paths", () => {
  if (process.platform === "win32") skip("covered by windows.sim.test.js");
  const { getLanguageConfig } = out("runner/languageConfig.js");
  const probed = [];
  const { existsSync } = fs;
  fs.existsSync = (p) => {
    probed.push(p);
    return true;
  };
  try {
    const commands = ["cpp", "c"].map((language) => getLanguageConfig(language).compile("/src/a.cpp", "/out"));
    assert.deepStrictEqual(commands.map((c) => [c.command, c.outputPath]), [["g++", "/out/solution.out"], ["gcc", "/out/solution.out"]]);
  } finally {
    fs.existsSync = existsSync;
  }
  assert.deepStrictEqual(probed, []);
});
