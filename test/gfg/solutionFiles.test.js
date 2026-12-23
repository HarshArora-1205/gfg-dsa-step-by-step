"use strict";
/** out/runner/solutionFiles.js: templates, driver composition, submission extraction, file creation. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { vscode, out, detailOf, solve, PROBLEMS, drivers } = require("./support");
const { test, tempDir } = require("../support/harness");
const files = out("runner/solutionFiles.js");
const { hasDriver } = out("runner/codeRunner.js");

const START = /^(\/\/|#)\{ Driver Code Starts/m;
const END = /^(\/\/|#) \} Driver Code Ends/m;
const scaledSum = detailOf(PROBLEMS.scaledSum);
const countBelow = detailOf(PROBLEMS.countBelow);
const squash = (text) => text.trim().replace(/\s+/g, " ");

for (const detail of [scaledSum, countBelow]) {
  for (const { id: language } of detail.languages) {
    test(`template ${detail.id} ${language}: starter inside the driver, and extraction gives the starter back`, () => {
      const template = files.buildTemplate(detail, language);
      assert.match(template, START);
      assert.match(template, END);
      assert.ok(template.includes(detail.starterCode[language].trim()));
      assert.ok(hasDriver(template, language), "the file is a complete program");
      assert.doesNotMatch(template, /Position this line/);
      const submission = files.extractSubmissionCode(template, language, detail);
      assert.strictEqual(squash(submission), squash(detail.starterCode[language]));
    });
  }
}

test("template java: the driver class is not public, so the file can be called Solution.java", () => {
  assert.match(drivers.javaTwoInts, /public class GFG/);
  assert.doesNotMatch(files.buildTemplate(scaledSum, "java"), /public\s+class/);
});

test("template cpp: fast I/O is added to a cin/cout main, never next to scanf", () => {
  assert.match(files.buildTemplate(scaledSum, "cpp"), /int main\(\) \{\n {4}ios::sync_with_stdio\(false\);/);
  const scanfDriver = { ...scaledSum, testHarness: { cpp: `#include <cstdio>\n${drivers.MARKER}\nint main() {\n    int t; scanf("%d", &t);\n}\n` } };
  assert.doesNotMatch(files.buildTemplate(scanfDriver, "cpp"), /sync_with_stdio/);
});

test("template cpp: a driver without includes gets them", () => {
  const bare = { ...scaledSum, testHarness: { cpp: `${drivers.MARKER}\nint main() {\n    return 0;\n}\n` } };
  assert.match(files.buildTemplate(bare, "cpp"), /#include <bits\/stdc\+\+\.h>\nusing namespace std;/);
});

test("template without starter code or driver: a runnable boilerplate with the title", () => {
  const bare = { id: "bare", title: "Bare Problem" };
  for (const language of ["cpp", "c", "java", "python", "javascript", "csharp"]) {
    const template = files.buildTemplate(bare, language);
    assert.ok(template.includes("Bare Problem"), language);
    if (language !== "csharp") assert.ok(hasDriver(template, language), language);
  }
});

test("splitHarness: at the marker, else before main (cpp, python), else at the end", () => {
  const marked = files.splitHarness(drivers.javaTwoInts, "java");
  assert.strictEqual(marked.before, "import java.util.*;\n\n");
  assert.match(marked.after, /^\npublic class GFG/);
  assert.match(files.splitHarness(drivers.pythonTwoInts, "python").after, /^\nif __name__/);
  assert.match(files.splitHarness(drivers.cppIntAndArray, "cpp").after, /^int main\(\)/);
  assert.strictEqual(files.splitHarness(drivers.pythonIntAndArray, "python").before, "");
  assert.deepStrictEqual(files.splitHarness(drivers.javaIntAndArray, "java"), { before: drivers.javaIntAndArray, after: "" });
});

test("composeWithHarness without markers adds no comments and keeps the user's code verbatim", () => {
  const code = solve(PROBLEMS.countBelow, "cpp", "return 7;");
  for (const [driver, language] of [[drivers.cppTwoInts, "cpp"], [drivers.cppIntAndArray, "cpp"], [drivers.javaIntAndArray, "java"]]) {
    const source = files.composeWithHarness(driver, code, language, { markers: false });
    assert.doesNotMatch(source, /Driver Code/);
    assert.ok(source.includes(code));
    if (language === "cpp") assert.ok(source.indexOf(code) < source.indexOf("int main"));
  }
});

test("extraction from a marker template keeps helpers the user added around the class", () => {
  const template = files.buildTemplate(scaledSum, "cpp").replace("class Solution", "int helper() { return 1; }\n\nclass Solution");
  assert.match(files.extractSubmissionCode(template, "cpp", scaledSum), /^int helper\(\) \{ return 1; \}\n\nclass Solution/);
});

test("extraction from a legacy C++ file: hand-written main, no markers, header comments dropped", () => {
  const legacy =
    "// Problem: Scaled Sum\n// URL: https://example.org\n#include <bits/stdc++.h>\nusing namespace std;\n\n" +
    "class Solution {\n  public:\n    int solve(int a, int b) { return a * b + a; }\n};\n\n" +
    "int main() {\n    int a, b;\n    cin >> a >> b;\n    cout << Solution().solve(a, b);\n}\n";
  const expected = "class Solution {\n  public:\n    int solve(int a, int b) { return a * b + a; }\n};\n";
  assert.strictEqual(files.extractSubmissionCode(legacy, "cpp", scaledSum), expected);
  assert.strictEqual(files.extractSubmissionCode(legacy, "cpp", undefined), expected, "without a cached detail too");
  assert.strictEqual(files.extractSubmissionCode(legacy.replace(/\n/g, "\r\n"), "cpp", scaledSum), expected, "CRLF file");
});

test("extraction from an old file that contains the driver's helper types but no markers", () => {
  const driver = `#include <bits/stdc++.h>\nusing namespace std;\n\nstruct Node { int data; };\n\n${drivers.MARKER}\n\nint main() { return 0; }\n`;
  const code = "class Solution {\n  public:\n    int f(Node* n) { return n->data; }\n};";
  const detail = { ...scaledSum, testHarness: { cpp: driver } };
  assert.strictEqual(files.extractSubmissionCode(driver.replace(drivers.MARKER, code), "cpp", detail), `${code}\n`);
});

test("extraction, python: everything above if __name__", () => {
  const code = "class Solution:\n    def solve(self, a, b):\n        return a";
  assert.strictEqual(files.extractSubmissionCode(`${code}\n\nif __name__ == "__main__":\n    print(1)\n`, "python"), `${code}\n`);
  assert.strictEqual(files.extractSubmissionCode(`${code}\n`, "python"), `${code}\n`);
});

test("extraction, java and c#: the class with main is dropped, braces in strings and comments are ignored", () => {
  const body = 'class Solution {\n    // }\n    String f() { return "}"; } /* } */\n    char c = \'}\';\n}';
  const mains = { java: "public static void main(String[] a) {}", csharp: "static void Main() {}" };
  for (const [language, main] of Object.entries(mains)) {
    const file = `${body}\n\nclass Driver {\n    ${main}\n}\n`;
    assert.strictEqual(files.extractSubmissionCode(file, language), `${body}\n`, language);
  }
});

test("extraction never returns an empty submission", () => {
  for (const language of ["cpp", "python", "java", "javascript"]) {
    const file = "//{ Driver Code Starts\nint x;\n// } Driver Code Ends\n";
    assert.notStrictEqual(files.extractSubmissionCode(file, language, scaledSum).trim(), "", language);
  }
});

test("extraction from a code-only Java file keeps helper classes and imports", () => {
  const file = "import java.util.function.*;\n\nclass Pair {\n    int x;\n}\n\nclass Solution {\n    int solve(int a, int b) { return new Pair().x; }\n}\n";
  const submission = files.extractSubmissionCode(file, "java", scaledSum);
  assert.match(submission, /class Pair/);
  assert.match(submission, /import java\.util\.function/);
});

test("a driver that already carries the site's Driver Code comments leaves none of them in the submission", () => {
  const driver = `#{ Driver Code Starts\nt = int(input())\n#} Driver Code Ends\n\n${drivers.PYTHON_MARKER}\n\n#{ Driver Code Starts.\nif __name__ == "__main__":\n    pass\n#} Driver Code Ends\n`;
  const detail = { ...scaledSum, testHarness: { python: driver } };
  const submission = files.extractSubmissionCode(files.buildTemplate(detail, "python"), "python", detail);
  assert.strictEqual(submission.trim(), detail.starterCode.python);
});

// ---------------------------------------------------------------------------
// ensureSolutionFile
// ---------------------------------------------------------------------------

function workspace(folder = "solutions") {
  const root = tempDir("ws");
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(root), name: "ws", index: 0 }];
  vscode.__state.config["gfgPractice.workspaceStorageFolder"] = folder;
  return path.join(root, folder);
}

test("ensureSolutionFile: <folder>/<id>/, file name per language", async () => {
  const root = workspace();
  const dir = path.join(root, countBelow.id);
  const created = {};
  for (const language of ["cpp", "java", "python", "javascript", "c", "csharp"]) created[language] = await files.ensureSolutionFile(countBelow, language);
  assert.deepStrictEqual(created, {
    cpp: path.join(dir, `${countBelow.id}.cpp`),
    java: path.join(dir, "Solution.java"),
    python: path.join(dir, `${countBelow.id}.py`),
    javascript: path.join(dir, `${countBelow.id}.js`),
    c: path.join(dir, `${countBelow.id}.c`),
    csharp: path.join(dir, "Solution.cs")
  });
  assert.strictEqual(fs.readFileSync(created.cpp, "utf8"), files.buildTemplate(countBelow, "cpp"));
});

test("ensureSolutionFile: tags and difficulty do not change the folder", async () => {
  const root = workspace();
  const file = await files.ensureSolutionFile({ ...countBelow, tags: ['a/b\\c:*?"<>|d'], difficulty: "School" }, "cpp");
  assert.strictEqual(path.relative(root, file), path.join(countBelow.id, `${countBelow.id}.cpp`));
  const untagged = await files.ensureSolutionFile({ ...scaledSum, tags: [] }, "cpp");
  assert.strictEqual(path.relative(root, untagged), path.join(scaledSum.id, `${scaledSum.id}.cpp`));
});

test("ensureSolutionFile: without a workspace the folder is under the home directory", async () => {
  workspace("home-solutions");
  vscode.workspace.workspaceFolders = undefined;
  const file = await files.ensureSolutionFile(scaledSum, "cpp");
  assert.ok(file.startsWith(path.join(process.env.HOME, "home-solutions") + path.sep), file);
});

test("ensureSolutionFile: an existing file is returned byte for byte unchanged", async () => {
  workspace();
  const contents = [Buffer.from("int main(){}\r\n\t// mine \u00e9\n"), Buffer.alloc(0), Buffer.from([0xff, 0xfe, 0x00])];
  for (const language of ["cpp", "java", "python"]) {
    const file = await files.ensureSolutionFile(scaledSum, language);
    for (const content of contents) {
      fs.writeFileSync(file, content);
      assert.strictEqual(await files.ensureSolutionFile(scaledSum, language), file);
      assert.ok(fs.readFileSync(file).equals(content), language);
    }
  }
});

test("ensureSolutionFile: a folder made under <topic>/<difficulty>/ moves to <folder>/<id>/ with its contents", async () => {
  const root = workspace();
  const existing = path.join(root, "Sorting", "Hard", scaledSum.id, `${scaledSum.id}.cpp`);
  fs.mkdirSync(path.dirname(existing), { recursive: true });
  fs.writeFileSync(existing, "// mine");
  fs.writeFileSync(path.join(path.dirname(existing), "notes.txt"), "kept");
  const moved = path.join(root, scaledSum.id, `${scaledSum.id}.cpp`);
  assert.strictEqual(await files.ensureSolutionFile(scaledSum, "cpp"), moved);
  assert.strictEqual(fs.readFileSync(moved, "utf8"), "// mine");
  assert.strictEqual(fs.readFileSync(path.join(root, scaledSum.id, "notes.txt"), "utf8"), "kept");
  assert.ok(!fs.existsSync(existing));
  assert.strictEqual(await files.existingSolutionPath(scaledSum, "cpp"), moved);
});

test("a problem with a LeetCode twin: the link is the file's first line, is added to an existing file once, and is not submitted", async () => {
  workspace();
  const twin = { ...scaledSum, id: "trailing-zeroes-in-factorial5134" };
  const link = "// LeetCode: https://leetcode.com/problems/factorial-trailing-zeroes/ (172. Factorial Trailing Zeroes)";
  const file = await files.ensureSolutionFile(twin, "cpp");
  const created = fs.readFileSync(file, "utf8");
  assert.strictEqual(created, `${link}\n${files.buildTemplate(twin, "cpp")}`);
  assert.strictEqual(files.extractSubmissionCode(created, "cpp", twin), files.extractSubmissionCode(files.buildTemplate(twin, "cpp"), "cpp", twin));
  assert.ok(!/LeetCode:/.test(files.extractSubmissionCode(created, "cpp", twin)));

  fs.writeFileSync(file, "// mine\r\nint x;\r\n");
  await files.ensureSolutionFile(twin, "cpp");
  await files.ensureSolutionFile(twin, "cpp");
  assert.strictEqual(fs.readFileSync(file, "utf8"), `${link}\r\n// mine\r\nint x;\r\n`);

  const python = await files.ensureSolutionFile(twin, "python");
  assert.match(fs.readFileSync(python, "utf8"), /^# LeetCode: https:\/\/leetcode\.com\/problems\/factorial-trailing-zeroes\//);
  assert.ok(!/LeetCode:/.test(files.extractSubmissionCode(fs.readFileSync(python, "utf8"), "python", twin)));

  for (const content of [Buffer.alloc(0), Buffer.from([0xff, 0xfe, 0x00])]) {
    fs.writeFileSync(file, content);
    await files.ensureSolutionFile(twin, "cpp");
    assert.ok(fs.readFileSync(file).equals(content), "an empty or non-text file is left alone");
  }
});

test("ensureSolutionFile: a solution written under the old placeholder comment is not overwritten", async () => {
  workspace();
  const file = await files.ensureSolutionFile(scaledSum, "cpp");
  const mine =
    "class Solution {\n  public:\n    // Implement the method described in the problem statement.\n" +
    "    int solve(int a, int b) { return a * b + a; } // an hour of work\n};\n";
  fs.writeFileSync(file, mine);
  await files.ensureSolutionFile(scaledSum, "cpp");
  assert.strictEqual(fs.readFileSync(file, "utf8"), mine);
});
