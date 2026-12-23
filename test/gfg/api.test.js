"use strict";
/** out/scraper/gfgApi.js: API response -> problem detail, examples -> judge stdin. */
const assert = require("assert");
const { out, detailOf, serveFixtures, PROBLEMS, SEPARATOR, example } = require("./support");
const { test } = require("../support/harness");
const api = out("scraper/gfgApi.js");
const { sanitizeProblemHtml } = out("scraper/sanitize.js");

const format = (...args) => ({ labels: args.map(([n]) => n), names: args.map(([n]) => n), datatypes: args.map(([, t]) => t) });

test("detail: identity, difficulty, tags, constraints and version", () => {
  const detail = detailOf(PROBLEMS.countBelow);
  assert.strictEqual(detail.id, "count-below-limit-9002");
  assert.strictEqual(detail.title, "Count Below Limit");
  assert.strictEqual(detail.url, "https://www.geeksforgeeks.org/problems/count-below-limit-9002/1");
  assert.strictEqual(detail.difficulty, "Medium");
  assert.deepStrictEqual(detail.tags, ["Arrays", "Searching"]);
  assert.deepStrictEqual(detail.companyTags, ["Acme"]);
  assert.strictEqual(detail.constraints, "1 ≤ n ≤ 10^5");
  assert.strictEqual(detail.accuracy, "61.20%");
  assert.strictEqual(detail.apiVersion, api.API_DETAIL_VERSION);
  assert.strictEqual(detail.multipleTestcase, true);
  assert.strictEqual(detailOf(PROBLEMS.singleRun).multipleTestcase, false);
});

test("languages: the site's dropdown order and labels, local ids", () => {
  assert.deepStrictEqual(detailOf(PROBLEMS.scaledSum).languages, [
    { id: "c", label: "C" },
    { id: "cpp", label: "C++ (17)" },
    { id: "java", label: "Java (21)" },
    { id: "python", label: "Python3" },
    { id: "csharp", label: "C#" },
    { id: "javascript", label: "JavaScript" }
  ]);
});

test("languages: unknown ones are dropped, a missing label gets a default", () => {
  const fixture = JSON.parse(JSON.stringify(PROBLEMS.swapCase));
  fixture.results.extra.initial_user_func.cobol = { user_code: "x", initial_code: "y" };
  fixture.results.extra.problem_languages = {};
  assert.deepStrictEqual(detailOf(fixture).languages, [{ id: "python", label: "Python3" }]);
});

test("starter code and driver are kept per language", () => {
  const detail = detailOf(PROBLEMS.scaledSum);
  const source = PROBLEMS.scaledSum.results.extra.initial_user_func;
  assert.deepStrictEqual(Object.keys(detail.starterCode).sort(), ["c", "cpp", "csharp", "java", "javascript", "python"]);
  assert.strictEqual(detail.starterCode.python, source.python3.user_code);
  assert.strictEqual(detail.testHarness.python, source.python3.initial_code);
  assert.strictEqual(detail.testHarness.java, source.java.initial_code);
});

test("examples, integer arguments", () => {
  const { samples, inputFormat } = detailOf(PROBLEMS.scaledSum);
  assert.deepStrictEqual(inputFormat, { labels: ["a", "b"], names: ["a", "b"], datatypes: ["INTEGER", "INTEGER"] });
  assert.deepStrictEqual(samples, [
    { input: "a = 3, b = 4", output: "15", explanation: "3 * 4 + 3", args: ["3", "4"], stdin: "3\n4" },
    { input: "a = 2, b = -5", output: "-8", explanation: undefined, args: ["2", "-5"], stdin: "2\n-5" }
  ]);
});

test("examples, integer and array: mapped by name even when the example lists them in another order", () => {
  const { samples, inputFormat } = detailOf(PROBLEMS.countBelow);
  assert.deepStrictEqual(inputFormat.labels, ["limit", "arr[]"]);
  assert.deepStrictEqual(samples.map((s) => s.stdin), ["5\n1 9 3", "2\n7 8"]);
  assert.deepStrictEqual(samples[1].args, ["2", "[7, 8]"]);
});

test("examples, string: quotes removed, commas and '=' inside the string kept", () => {
  const [sample] = detailOf(PROBLEMS.swapCase).samples;
  assert.deepStrictEqual(sample.args, ["Ab, c = d"]);
  assert.strictEqual(sample.stdin, "Ab, c = d");
});

test("examples, 2D array: passed through in bracket form", () => {
  const detail = detailOf(PROBLEMS.rowTotals);
  assert.deepStrictEqual(detail.samples.map((s) => s.stdin), ["[[1, 2, 3], [4, 5, 6]]", "[[-1], [1]]"]);
});

test("a judge that reads a matrix as plain rows gets plain rows", () => {
  for (const [judge, expected] of [["1 2\n3 4", "5 6\n7 8"], ["12\n34", "56\n78"]]) {
    const fixture = JSON.parse(JSON.stringify(PROBLEMS.rowTotals));
    fixture.results.test_cases = judge;
    fixture.results.problem_question = example("mat[][] = [[5, 6], [7, 8]]", "[11, 15]");
    assert.strictEqual(detailOf(fixture).samples[0].stdin, expected);
  }
});

test("the judge's default case; converting its display form gives the judge's own stdin", () => {
  for (const fixture of Object.values(PROBLEMS)) {
    const { defaultCase, inputFormat } = detailOf(fixture);
    assert.strictEqual(defaultCase.stdin, fixture.results.test_cases.split(SEPARATOR).join("\n"));
    assert.strictEqual(api.argsToStdin(defaultCase.args, inputFormat), defaultCase.stdin, fixture.results.slug);
  }
});

test("a statement without examples has no samples but keeps the default case", () => {
  const detail = detailOf(PROBLEMS.noExamples);
  assert.deepStrictEqual(detail.samples, []);
  assert.deepStrictEqual(detail.defaultCase, { args: ["41"], stdin: "41" });
});

test("an example that does not show every argument is refused, not guessed", () => {
  const [sample] = detailOf(PROBLEMS.hiddenArgument).samples;
  assert.strictEqual(sample.input, "n = 3, arr[] = [4, 5, 6]");
  assert.strictEqual(sample.output, "5");
  assert.strictEqual(sample.args, undefined);
  assert.strictEqual(sample.stdin, undefined);
});

test("the sanitiser is applied to the statement and the input-format note", () => {
  const fixture = JSON.parse(JSON.stringify(PROBLEMS.scaledSum));
  fixture.results.problem_question += '<script>alert(1)</script><b onclick="x()">bold</b>';
  fixture.results.custom_input_format = "<p>two lines</p><script>alert(2)</script>";
  const seen = [];
  const hooked = detailOf(fixture, (html) => {
    seen.push(html);
    return "CLEAN";
  });
  assert.deepStrictEqual([hooked.descriptionHtml, hooked.customInputFormatHtml, seen.length], ["CLEAN", "CLEAN", 2]);
  const real = detailOf(fixture, sanitizeProblemHtml);
  assert.doesNotMatch(real.descriptionHtml + real.customInputFormatHtml, /<script|onclick|alert/);
  assert.match(real.descriptionHtml, /<b>bold<\/b>/);
});

test("parseExamples: only <pre> blocks count, several per block, entities decoded", () => {
  const html =
    "<p>The Input: is described here. Output: too.</p>" +
    "<pre>Example 1:\nInput: s = &quot;a &lt; b&quot;\nOutput: 1\nExample 2:\nInput: s = &quot;&amp;lt;&quot;\nOutput: 2\nExplanation: why\nnot</pre>";
  assert.deepStrictEqual(api.parseExamples(html), [
    { input: 's = "a < b"', output: "1", explanation: undefined },
    { input: 's = "&lt;"', output: "2", explanation: "why\nnot" }
  ]);
  assert.deepStrictEqual(api.parseExamples("<p>Input: 1</p>"), []);
  assert.deepStrictEqual(api.parseExamples(undefined), []);
  assert.strictEqual(api.parseExamples(example("n = 1", "2").repeat(15)).length, 10, "capped");
});

test("parseDisplayInput: unlabelled single value, positional names, refusals", () => {
  const n = format(["n", "INTEGER"]);
  assert.deepStrictEqual(api.parseDisplayInput("145", n), ["145"]);
  assert.deepStrictEqual(api.parseDisplayInput("x = 7", n), ["7"], "a different name is fine when the count matches");
  assert.strictEqual(api.parseDisplayInput("n = seven", n), null, "wrong type");
  assert.strictEqual(api.parseDisplayInput("n = [1, 2]", n), null, "array for an integer");
  assert.strictEqual(api.parseDisplayInput("", n), null);
  assert.strictEqual(api.parseDisplayInput("n = 1", undefined), null);
  assert.strictEqual(api.parseDisplayInput("arr = [[1], [2]]", format(["arr", "INTEGER_ARRAY"])), null, "2D for 1D");
});

test("valueToStdin per datatype", () => {
  const cases = [
    ["5", "INTEGER", "5"],
    ["[1, 2, 3]", "INTEGER_ARRAY", "1 2 3"],
    ["[]", "INTEGER_ARRAY", ""],
    ["{1, 2, 3}", "INTEGER_ARRAY", "1 2 3"],
    ["1 2 3", "INTEGER_ARRAY", "1 2 3"],
    ['["ab", "cd"]', "STRING_ARRAY", "ab cd"],
    ["1 -> 2 -> 3", "LINKED_LIST", "1 2 3"],
    ["[1, 2, N, 3]", "BINARY_TREE_NODE", "1 2 N 3"],
    ["[[1, 2], [3, 4]]", "INTEGER_2D_ARRAY", "[[1, 2], [3, 4]]"],
    ["ab\r\ncd", "STRING_2D_ARRAY", "ab\ncd"],
    ['"hi there"', "STRING", "hi there"],
    ["'x'", "CHARACTER", "x"]
  ];
  for (const [value, type, expected] of cases) assert.strictEqual(api.valueToStdin(value, type), expected, `${type} ${value}`);
});

test("fetchProblemDetailViaApi: one request, HTTP errors and empty answers are errors", async () => {
  const requests = serveFixtures();
  const detail = await api.fetchProblemDetailViaApi("swap-case-9003", "https://example.org/p", (html) => html);
  assert.strictEqual(detail.url, "https://example.org/p");
  assert.deepStrictEqual(requests, ["https://practiceapi.geeksforgeeks.org/api/vr/problems/swap-case-9003/"]);
  await assert.rejects(api.fetchProblemDetailViaApi("unknown"), /HTTP 404/);
  global.fetch = async () => ({ ok: true, json: async () => ({ results: {} }) });
  await assert.rejects(api.fetchProblemDetailViaApi("empty"), /no problem data/);
});
