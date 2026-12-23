"use strict";
/** Cases from the code review that the other files do not cover. */
const assert = require("assert");
const { out } = require("./support");
const { test } = require("../support/harness");
const files = out("runner/solutionFiles.js");
const runner = out("runner/codeRunner.js");

const squash = (text) => String(text).trim().replace(/\s+/g, " ");

test("a starter that is a whole program is the template, and the whole file is submitted", () => {
  const starter = "#include <iostream>\nusing namespace std;\n\nint main() {\n    int a, b, c;\n    cin >> a >> b >> c;\n    // code here\n    return 0;\n}\n";
  const detail = { id: "largest-of-three", title: "Largest of three", starterCode: { cpp: starter }, testHarness: { cpp: "//" }, multipleTestcase: true };
  const template = files.buildTemplate(detail, "cpp");
  assert.strictEqual(squash(template), squash(starter));
  assert.strictEqual((files.blankCommentsAndStrings(template).match(/\bmain\s*\(/g) || []).length, 1, "one main, not two");
  const edited = template.replace("// code here", "cout << max(a, max(b, c));");
  assert.strictEqual(files.extractSubmissionCode(edited, "cpp", detail), edited);
  assert.strictEqual(runner.needsTestCount(edited, "cpp", detail, false), false, "its own main reads no test count");
});

test("a driver that is only a comment counts as no driver", () => {
  assert.strictEqual(files.usableHarness({ testHarness: { cpp: "//", python: "# driver\n" } }, "cpp"), undefined);
  assert.strictEqual(files.usableHarness({ testHarness: { python: "# driver\n" } }, "python"), undefined);
  assert.ok(files.usableHarness({ testHarness: { python: "print(1)\n" } }, "python"));
});

test("int32_t main and a trailing-return main are entry points; a commented-out main is not", () => {
  assert.strictEqual(runner.hasDriver("#define int long long\nint32_t main() { return 0; }", "cpp"), true);
  assert.strictEqual(runner.hasDriver("auto main() -> int { return 0; }", "cpp"), true);
  assert.strictEqual(runner.hasDriver("// int main() { }\nclass Solution {};", "cpp"), false);
  assert.strictEqual(runner.hasDriver("class Solution { int mainValue(); };", "cpp"), false);
});

test("Java imports typed below a class are moved to the top, once", () => {
  const moved = files.hoistJavaImports("import java.io.*;\nclass A {}\nimport java.util.*;\nimport java.io.*;\nclass B {}\n");
  assert.strictEqual(moved, "import java.util.*;\nimport java.io.*;\nclass A {}\nclass B {}\n");
  const untouched = "import java.util.*;\n\nclass A {}\n";
  assert.strictEqual(files.hoistJavaImports(untouched), untouched);
});

test("the test count of a hand-written main is judged from the main only", () => {
  const loopInSolution = "class Solution { public: int f(int n) { int s = 0; while (n--) s += n; return s; } };\nint main() { int n; cin >> n; Solution o; cout << o.f(n); }\n";
  assert.strictEqual(runner.readsTestCount(loopInSolution, "cpp"), false);
  assert.strictEqual(runner.readsTestCount("int main() { int t; cin >> t; while (t--) { } }", "cpp"), true);
  assert.strictEqual(runner.readsTestCount("int main() { int k; cin >> k; while (k--) { } }", "cpp"), false);
  assert.strictEqual(runner.readsTestCount("def main():\n    t = int(input())\n    for _ in range(t):\n        pass\n\nif __name__ == '__main__':\n    main()\n", "python"), true);
  assert.strictEqual(runner.readsTestCount("def f(n):\n    t = int(input())\n\nif __name__ == '__main__':\n    print(f(int(input())))\n", "python"), false);
});

test("the main class of a Java file: comments and nested classes do not count", () => {
  assert.strictEqual(runner.javaMainClass("// helper class for input\nclass Solution { static class Node {} }\nclass Main { public static void main(String[] a) {} }"), "Main");
  assert.strictEqual(runner.javaMainClass("/* class Fake { */ class Real { public static void main(String[] a) {} }"), "Real");
  assert.strictEqual(runner.javaPublicClass("class A {}\npublic class B { class C {} }"), "B");
});

test("rows printed one per line must match the expected rows, not just the same numbers", () => {
  assert.strictEqual(runner.outputsMatch("1 2\n3\n", "[[1, 2], [3]]"), true);
  assert.strictEqual(runner.outputsMatch("1\n2 3\n", "[[1, 2], [3]]"), false);
  assert.strictEqual(runner.outputsMatch("[[1, 2], [3]]\n", "[[1, 2], [3]]"), true);
});
