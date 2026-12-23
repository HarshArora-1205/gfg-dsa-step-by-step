"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.runAgainstSamples = runAgainstSamples;
exports.runCases = runCases;
exports.outputsMatch = outputsMatch;
exports.cleanProgramOutput = cleanProgramOutput;
exports.hasDriver = hasDriver;
exports.readsTestCount = readsTestCount;
exports.javaMainClass = javaMainClass;
exports.needsTestCount = needsTestCount;
exports.javaPublicClass = javaPublicClass;
exports.legacyDisplayToStdin = legacyDisplayToStdin;
const child_process_1 = require("child_process");
const fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
const languageConfig_1 = require("./languageConfig");
const solutionFiles_1 = require("./solutionFiles");
const RUN_TIMEOUT_MS = 5000;
const COMPILE_TIMEOUT_MS = 60000;
const MAX_OUTPUT_CHARS = 200000;
function normalizeOutput(text) {
    return String(text ?? '')
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((line) => line.trimEnd())
        .join('\n')
        .trim();
}
/** GfG drivers print a lone "~" after every test case; it is not part of the answer. */
function cleanProgramOutput(text) {
    return normalizeOutput(String(text ?? '')
        .replace(/\r\n/g, '\n')
        .split('\n')
        .filter((line) => line.trim() !== '~')
        .join('\n'));
}
function canonicalTokens(text) {
    return normalizeOutput(text)
        .replace(/[\[\](),"'{}]/g, ' ')
        .split(/\s+/)
        .filter(Boolean)
        .map((tok) => {
        const lower = tok.toLowerCase();
        if (lower === 'true')
            return '1';
        if (lower === 'false')
            return '0';
        return tok;
    });
}
/**
 * Statement examples are written for humans ("[1, 2]", "true", "\"abc\"")
 * while drivers print for the judge ("1 2", "1" or "true", abc). Compare the
 * exact text first, then fall back to comparing the bare values.
 */
/** Rows of a nested list written for humans, e.g. "[[1, 2], [3]]" -> ["1, 2", "3"]; null when it is not one. */
function nestedRows(text) {
    const t = normalizeOutput(text);
    if (!/^\[\s*\[[\s\S]*\]\s*\]$/.test(t)) {
        return null;
    }
    const rows = [];
    let depth = 0;
    let start = -1;
    for (let i = 0; i < t.length; i++) {
        if (t[i] === '[') {
            depth += 1;
            if (depth === 2)
                start = i + 1;
        }
        else if (t[i] === ']') {
            if (depth === 2 && start >= 0)
                rows.push(t.slice(start, i));
            depth -= 1;
        }
    }
    return rows;
}
function tokensEqual(at, et) {
    if (at.length !== et.length)
        return false;
    for (let i = 0; i < at.length; i++) {
        if (at[i] === et[i])
            continue;
        const isDecimal = /^[+-]?(\d+\.\d*|\.\d+|\d+)(e[+-]?\d+)?$/i;
        if (isDecimal.test(at[i]) && isDecimal.test(et[i]) && (at[i].includes('.') || et[i].includes('.'))) {
            const x = Number(at[i]);
            const y = Number(et[i]);
            if (Math.abs(x - y) <= 1e-6 * Math.max(1, Math.abs(y)))
                continue;
        }
        return false;
    }
    return true;
}
/**
 * Statement examples are written for humans ("[1, 2]", "true", "\"abc\"")
 * while drivers print for the judge ("1 2", "1" or "true", abc). Compare the
 * exact text first, then fall back to comparing the bare values.
 */
function outputsMatch(actual, expected) {
    const a = cleanProgramOutput(actual);
    const e = normalizeOutput(expected);
    if (a === e)
        return true;
    // A list of rows printed one row per line must have the same rows, not just the same numbers.
    const expectedRows = nestedRows(e);
    const actualLines = a.split('\n').filter((line) => line.trim() !== '');
    if (expectedRows && expectedRows.length > 1 && actualLines.length > 1 && !/[\[\]]/.test(a)) {
        return expectedRows.length === actualLines.length &&
            expectedRows.every((row, i) => tokensEqual(canonicalTokens(actualLines[i]), canonicalTokens(row)));
    }
    return tokensEqual(canonicalTokens(a), canonicalTokens(e));
}
/** Kills the process and everything it started (a wrapper script or launcher shim leaves the real program running otherwise). */
function killProcessTree(child) {
    try {
        if (process.platform === 'win32') {
            const killer = (0, child_process_1.spawn)('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
            killer.on('error', () => {
                try {
                    child.kill();
                }
                catch {
                    // already gone
                }
            });
        }
        else {
            process.kill(-child.pid, 'SIGKILL'); // the child leads its own process group (detached)
        }
    }
    catch {
        try {
            child.kill('SIGKILL');
        }
        catch {
            // already gone
        }
    }
}
function runProcess(command, args, stdin, cwd, timeoutMs = RUN_TIMEOUT_MS, env) {
    return new Promise((resolve) => {
        const started = Date.now();
        let child;
        try {
            child = (0, child_process_1.spawn)(command, args, { cwd, env, detached: process.platform !== 'win32', windowsHide: true });
        }
        catch (err) {
            resolve({ stdout: '', stderr: String(err?.message ?? err), timedOut: false, exitCode: -1, durationMs: 0, spawnError: err });
            return;
        }
        let stdout = '';
        let stderr = '';
        let timedOut = false;
        let spawnError;
        let settled = false;
        let graceTimer;
        const finish = (exitCode, signal) => {
            if (settled)
                return;
            settled = true;
            clearTimeout(timer);
            clearTimeout(graceTimer);
            resolve({ stdout, stderr, timedOut, exitCode, signal, durationMs: Date.now() - started, spawnError });
        };
        const timer = setTimeout(() => {
            timedOut = true;
            killProcessTree(child);
            // Don't wait for 'close' forever: a grandchild may still hold the pipes open.
            graceTimer = setTimeout(() => finish(null, 'SIGKILL'), 1500);
        }, timeoutMs);
        // Decode as a stream: a multi-byte character can be split between two chunks.
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        child.stdout.on('data', (d) => {
            if (stdout.length < MAX_OUTPUT_CHARS)
                stdout += d;
        });
        child.stderr.on('data', (d) => {
            if (stderr.length < MAX_OUTPUT_CHARS)
                stderr += d;
        });
        child.on('error', (err) => {
            spawnError = err;
            stderr += `\n${err.message}`;
            finish(-1);
        });
        child.on('close', (exitCode, signal) => finish(exitCode, signal));
        child.stdin.on('error', () => undefined); // program exited without reading all of its input
        child.stdin.write(stdin);
        child.stdin.end();
    });
}
/** Environment with `dir` in front of PATH (a MinGW g++ outside PATH needs its own folder to find its DLLs). */
function envWithPathDir(dir) {
    const env = { ...process.env };
    const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
    env[key] = env[key] ? `${dir}${path.delimiter}${env[key]}` : dir;
    return env;
}
/** Whether the file already contains the code that reads stdin and calls the solution. */
function hasDriver(source, language) {
    const src = String(source || '');
    // Templates written by this extension wrap the site's driver in these markers (some
    // Python drivers have no __main__ guard, so the markers are the only sign).
    if (/^[ \t]*(?:\/\/|#)[ \t]*\{[ \t]*Driver Code Starts/m.test(src)) {
        return true;
    }
    return (0, solutionFiles_1.hasEntryPoint)(src, language);
}
const TEST_COUNT_NAMES = '(?:t|tc|tt|tests?|test_?cases?)';
/**
 * Whether a hand-written main starts by reading how many test cases follow.
 * Only looks at the main part and only at the usual variable names, so a
 * `while (n--)` or `while (k--)` in the solution is not mistaken for it.
 * (For the site's own drivers the API says whether there is a count.)
 */
function readsTestCount(source, language) {
    const raw = String(source || '');
    if (language === 'python') {
        const guard = /^if\s+__name__\s*==\s*['"]__main__['"]\s*:/m.exec(raw);
        let scope = guard ? raw.slice(guard.index) : raw;
        // "if __name__ == '__main__': main()": the reading happens in that function
        const called = guard ? /^\s+(\w+)\(\)\s*$/m.exec(scope) : null;
        const body = called ? new RegExp(`^def\\s+${called[1]}\\s*\\([^)]*\\)\\s*:[^\\n]*\\n((?:[ \\t]+[^\\n]*\\n|[ \\t]*\\n)*)`, 'm').exec(raw) : null;
        if (body)
            scope = `${body[1]}\n${scope}`;
        return new RegExp(`\\b${TEST_COUNT_NAMES}\\s*=\\s*int\\s*\\(\\s*(?:input|sys\\.stdin\\.readline)\\s*\\(\\s*\\)`, 'i').test(scope) ||
            /for\s+\w+\s+in\s+range\s*\(\s*int\s*\(\s*(?:input|sys\.stdin\.readline)\s*\(\s*\)/.test(scope);
    }
    const text = (0, solutionFiles_1.blankCommentsAndStrings)(raw, language);
    let from = 0;
    if (language === 'cpp' || language === 'c') {
        from = Math.max(0, text.search(/\b(?:int|signed|int32_t|auto)\s+main\s*\(/));
    }
    else if (language === 'java') {
        from = Math.max(0, text.search(/\bstatic\s+void\s+main\s*\(/));
    }
    const src = text.slice(from);
    const N = TEST_COUNT_NAMES;
    return new RegExp(`\\bwhile\\s*\\(\\s*${N}\\s*--`, 'i').test(src) ||
        new RegExp(`\\bwhile\\s*\\(\\s*--\\s*${N}\\b`, 'i').test(src) ||
        new RegExp(`\\bcin\\s*>>\\s*${N}\\b`, 'i').test(src) ||
        new RegExp(`\\bscanf\\s*\\(\\s*"[^"]*"\\s*,\\s*&\\s*${N}\\s*\\)`, 'i').test(src) ||
        new RegExp(`\\b${N}\\s*=\\s*(?:Integer\\.parseInt|Number|parseInt|\\w+\\.nextInt)\\s*\\(`, 'i').test(src) ||
        new RegExp(`;\\s*\\w+\\s*<\\s*${N}\\s*;`, 'i').test(src) ||
        /\bstoi\s*\(\s*ts\s*\)/.test(src);
}
/**
 * Whether the program expects the number of test cases on the first line.
 * The site's driver (added by the runner, or already in the file) reads one
 * exactly when the API says so; only a hand-written main is judged by its code.
 */
function needsTestCount(original, language, problem, fromHarness) {
    const harness = (0, solutionFiles_1.usableHarness)(problem, language);
    const siteDriver = Boolean(fromHarness) ||
        /^[ \t]*(?:\/\/|#)[ \t]*\{[ \t]*Driver Code Starts/m.test(original) ||
        Boolean(harness && (0, solutionFiles_1.containsHarnessTail)(original, harness, language));
    if (siteDriver && typeof problem?.multipleTestcase === 'boolean') {
        return problem.multipleTestcase;
    }
    if (fromHarness) {
        return true;
    }
    return readsTestCount(original, language);
}
/** The top-level class whose body holds `static void main` (comments and nested classes don't count). */
function javaMainClass(source) {
    const text = (0, solutionFiles_1.blankCommentsAndStrings)(source);
    const mainIdx = text.search(/\bstatic\s+void\s+main\s*\(/);
    const classes = (0, solutionFiles_1.topLevelClasses)(source);
    const owner = mainIdx >= 0 ? classes.find((c) => mainIdx >= c.start && mainIdx < c.end) : undefined;
    return owner?.name ?? classes[0]?.name ?? 'Main';
}
function javaPublicClass(source) {
    const text = (0, solutionFiles_1.blankCommentsAndStrings)(source);
    const cls = (0, solutionFiles_1.topLevelClasses)(source).find((c) => /^\s*public\b/.test(text.slice(c.start, c.end).split('{')[0]));
    return cls?.name;
}
/**
 * Runs the solution against test cases. Each case is
 * `{ stdin?, input, output, label? }` where `stdin` is the judge-format body
 * for ONE test case (no leading test count - that is added here when the
 * driver expects it) and `input` is what to show the user.
 */
async function runCases(sourcePath, language, problem, cases) {
    const casesToRun = Array.isArray(cases) ? cases : [];
    if (casesToRun.length === 0) {
        return {
            results: [],
            compileError: 'No test cases to run. Add one under "Test cases" in the problem panel.'
        };
    }
    if (language === 'csharp') {
        return { results: [], compileError: 'C# solutions cannot be run locally yet. Use "Open on GfG" to run it on the site.' };
    }
    const config = (0, languageConfig_1.getLanguageConfig)(language);
    const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'gfg-practice-'));
    let runCommand = { command: '', args: [] };
    try {
        const original = await fs.promises.readFile(sourcePath, 'utf-8');
        const harness = (0, solutionFiles_1.usableHarness)(problem, language);
        const fileHasDriver = hasDriver(original, language);
        let source = original;
        let fromHarness = false;
        if (!fileHasDriver && harness) {
            source = (0, solutionFiles_1.composeWithHarness)(harness, original, language, { markers: false });
            fromHarness = true;
        }
        else if (!fileHasDriver && (language === 'cpp' || language === 'c' || language === 'java')) {
            return {
                results: [],
                compileError: 'This file has no main() and GfG did not provide a driver for this problem, so there is nothing to run. Add a main() that reads the input and calls your solution.'
            };
        }
        const wantsCount = needsTestCount(original, language, problem, fromHarness);
        let executableSourcePath = sourcePath;
        if (language === 'java') {
            // An import typed next to the solution sits below the driver's classes; javac needs it on top.
            source = (0, solutionFiles_1.hoistJavaImports)(source);
            const fileName = `${javaPublicClass(source) ?? path.basename(sourcePath, '.java')}.java`;
            executableSourcePath = path.join(tmpDir, fileName);
            await fs.promises.writeFile(executableSourcePath, source, 'utf-8');
        }
        else if (fromHarness) {
            executableSourcePath = path.join(tmpDir, `gfg-harness${path.extname(sourcePath)}`);
            await fs.promises.writeFile(executableSourcePath, source, 'utf-8');
        }
        const compileStep = config.compile(executableSourcePath, tmpDir);
        // A compiler given by full path (e.g. C:\msys64\ucrt64\bin\g++.exe) is usually not on PATH,
        // and neither are the runtime DLLs the compiled program needs.
        const env = compileStep && path.isAbsolute(compileStep.command) ? envWithPathDir(path.dirname(compileStep.command)) : undefined;
        if (compileStep) {
            runCommand = { command: compileStep.command, args: compileStep.args };
            const compileResult = await runProcess(compileStep.command, compileStep.args, '', tmpDir, COMPILE_TIMEOUT_MS, env);
            if (compileResult.spawnError?.code === 'ENOENT') {
                throw compileResult.spawnError;
            }
            if (compileResult.exitCode !== 0) {
                const message = (compileResult.timedOut ? 'Compilation timed out.\n' : '') + (compileResult.stderr || compileResult.stdout || 'Compilation failed.');
                return { compileError: message.split(executableSourcePath).join(path.basename(sourcePath)), results: [] };
            }
            if (language === 'java') {
                const run = config.run(executableSourcePath, compileStep.outputPath);
                const className = javaMainClass(source);
                runCommand = { command: run.command, args: run.args.map((a) => (a === '__CLASS_NAME__' ? className : a)) };
            }
            else {
                runCommand = config.run(executableSourcePath, compileStep.outputPath);
            }
        }
        else {
            runCommand = config.run(executableSourcePath, null);
        }
        const results = [];
        for (let i = 0; i < casesToRun.length; i++) {
            const testCase = casesToRun[i] || {};
            const display = String(testCase.input ?? testCase.stdin ?? '');
            const expected = String(testCase.output ?? '');
            if (typeof testCase.stdin !== 'string') {
                results.push({
                    sampleIndex: i,
                    label: testCase.label,
                    input: display,
                    expectedOutput: expected,
                    actualOutput: '',
                    passed: false,
                    skipped: true,
                    errorOutput: 'This example could not be converted to the judge\'s input format automatically. Fill in the argument boxes for this case and run it again.'
                });
                continue;
            }
            const unix = testCase.stdin.replace(/\r\n/g, '\n');
            const body = testCase.exact ? unix : unix.replace(/\s+$/, '');
            const stdin = `${wantsCount ? '1\n' : ''}${body}\n`;
            const run = await runProcess(runCommand.command, runCommand.args, stdin, tmpDir, RUN_TIMEOUT_MS, env);
            if (run.spawnError?.code === 'ENOENT') {
                throw run.spawnError;
            }
            const actual = cleanProgramOutput(run.stdout);
            const crashed = !run.timedOut && run.exitCode !== 0;
            const hasExpected = normalizeOutput(expected) !== '';
            const passed = !run.timedOut && !crashed && (hasExpected ? outputsMatch(run.stdout, expected) : true);
            let errorOutput = run.stderr || undefined;
            if (crashed) {
                const why = run.signal ? `Runtime error (${run.signal})` : `Runtime error (exit code ${run.exitCode})`;
                errorOutput = errorOutput ? `${why}\n${errorOutput}` : why;
            }
            results.push({
                sampleIndex: i,
                label: testCase.label,
                input: display,
                stdin,
                expectedOutput: expected,
                actualOutput: actual,
                passed,
                hasExpected,
                errorOutput,
                timedOut: run.timedOut,
                exitCode: run.exitCode,
                durationMs: run.durationMs
            });
        }
        return { results };
    }
    catch (err) {
        const isMissingBinary = err?.code === 'ENOENT';
        return {
            compileError: isMissingBinary
                ? `Could not find the "${runCommand.command || 'compiler/interpreter'}" executable. Install it and ensure it's on your PATH, or set gfgPractice.compilerPaths in Settings.`
                : String(err?.message ?? err),
            results: []
        };
    }
    finally {
        fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
}
/** Legacy display-format example ("n = 5, m = 2") -> best-effort stdin, for details cached before the API loader existed. */
function legacyDisplayToStdin(text) {
    return String(text ?? '').replace(/\b[A-Za-z_]\w*\s*(?:\[\s*\])*\s*=\s*/g, '').replace(/[\[\],]/g, ' ').replace(/[ \t]+/g, ' ').trim();
}
/**
 * Kept for callers that pass samples straight from the problem. `overrideSamples`
 * entries are raw stdin (the "custom stdin" box): `{ input, output }`.
 */
async function runAgainstSamples(sourcePath, language, problem, overrideSamples) {
    const cases = Array.isArray(overrideSamples)
        ? overrideSamples.map((s) => ({ stdin: String(s.stdin ?? s.input ?? ''), input: String(s.input ?? ''), output: s.output }))
        : (problem?.samples || []).map((s) => ({
            stdin: typeof s.stdin === 'string' ? s.stdin : (problem?.apiVersion ? undefined : legacyDisplayToStdin(s.input)),
            input: s.input,
            output: s.output
        }));
    if (cases.length === 0) {
        return {
            results: [],
            compileError: 'No sample test cases were found for this problem. Add your own under "Test cases" in the problem panel.'
        };
    }
    return runCases(sourcePath, language, problem, cases);
}
//# sourceMappingURL=codeRunner.js.map
