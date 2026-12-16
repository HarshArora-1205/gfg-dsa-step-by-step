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
const child_process_1 = require("child_process");
const fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
const languageConfig_1 = require("./languageConfig");
const RUN_TIMEOUT_MS = 5000;
function normalizeOutput(text) {
    return text
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((line) => line.trimEnd())
        .join('\n')
        .trim();
}
function normalizeHarnessOutput(text) {
    return text
        .split('\n')
        .filter((line) => line.trim() !== '~')
        .join('\n');
}
function normalizeHarnessInput(text) {
    // GfG examples often display named values such as "n = 5" rather than
    // judge stdin. Keep the value while removing the presentation label.
    return text.replace(/\b[A-Za-z_]\w*\s*=\s*/g, '').trim();
}
function runProcess(command, args, stdin, cwd) {
    return new Promise((resolve) => {
        const child = (0, child_process_1.spawn)(command, args, { cwd });
        let stdout = '';
        let stderr = '';
        let timedOut = false;
        const timer = setTimeout(() => {
            timedOut = true;
            child.kill('SIGKILL');
        }, RUN_TIMEOUT_MS);
        child.stdout.on('data', (d) => (stdout += d.toString()));
        child.stderr.on('data', (d) => (stderr += d.toString()));
        child.on('error', (err) => {
            stderr += `\n${err.message}`;
        });
        child.on('close', (exitCode) => {
            clearTimeout(timer);
            resolve({ stdout, stderr, timedOut, exitCode });
        });
        child.stdin.write(stdin);
        child.stdin.end();
    });
}
/** Best-effort extraction of a Java public class name, needed to invoke `java ClassName`. */
function extractJavaClassName(sourceCode) {
    const match = sourceCode.match(/public\s+class\s+(\w+)/);
    return match ? match[1] : 'Main';
}
async function runAgainstSamples(sourcePath, language, problem, overrideSamples) {
    const samplesToRun = Array.isArray(overrideSamples) ? overrideSamples : (problem.samples || []);
    if (samplesToRun.length === 0) {
        return {
            results: [],
            compileError: 'No sample test cases were found for this problem in the cached data. Try GfG: Refresh Topic List, or use the Custom Test Case runner below.'
        };
    }
    const config = (0, languageConfig_1.getLanguageConfig)(language);
    const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'gfg-practice-'));
    let runCommand = { command: '', args: [] };
    try {
        let executableSourcePath = sourcePath;
        const harness = problem.testHarness?.[language];
        const sourceContent = language === 'cpp' ? await fs.promises.readFile(sourcePath, 'utf-8') : '';
        const hasMain = language === 'cpp' && /\bint\s+main\s*\(/.test(sourceContent);
        const readsTestCount = hasMain && (/\bwhile\s*\(\s*t\s*--\s*\)/.test(sourceContent) ||
            /\bcin\s*>>\s*t\b/.test(sourceContent) ||
            /\bstoi\s*\(\s*ts\s*\)/.test(sourceContent));
        const useHarnessIo = language === 'cpp' && ((!hasMain && Boolean(harness)) || readsTestCount);
        if (language === 'cpp' && harness && !hasMain) {
            const combined = harness.includes('//Position this line where user code will be pasted.')
                ? harness.replace('//Position this line where user code will be pasted.', `${sourceContent}\n\n//Position this line where user code will be pasted.`)
                : `${sourceContent}\n\n${harness}`;
            executableSourcePath = path.join(tmpDir, 'gfg-harness.cpp');
            await fs.promises.writeFile(executableSourcePath, combined, 'utf-8');
        }
        const compileStep = config.compile(executableSourcePath, tmpDir);
        if (compileStep) {
            const compileResult = await runProcess(compileStep.command, compileStep.args, '', tmpDir);
            if (compileResult.exitCode !== 0) {
                return { compileError: compileResult.stderr || 'Compilation failed.', results: [] };
            }
            if (language === 'java') {
                const sourceCode = await fs.promises.readFile(sourcePath, 'utf-8');
                const className = extractJavaClassName(sourceCode);
                const run = config.run(sourcePath, compileStep.outputPath);
                runCommand = { command: run.command, args: run.args.map((a) => (a === '__CLASS_NAME__' ? className : a)) };
            }
            else {
                runCommand = config.run(sourcePath, compileStep.outputPath);
            }
        }
        else {
            runCommand = config.run(sourcePath, null);
        }
        const results = [];
        for (let i = 0; i < samplesToRun.length; i++) {
            const sample = samplesToRun[i];
            const normalizedInput = Array.isArray(overrideSamples) ? String(sample.input ?? '') : normalizeHarnessInput(sample.input);
            const sampleInput = useHarnessIo ? `1\n${normalizedInput}` : (hasMain ? normalizedInput : sample.input);
            const { stdout, stderr, timedOut } = await runProcess(runCommand.command, runCommand.args, sampleInput, tmpDir);
            const actualOutput = normalizeOutput((useHarnessIo || hasMain) ? normalizeHarnessOutput(stdout) : stdout);
            const expectedOutput = normalizeOutput(sample.output ?? '');
            const passed = !timedOut && (expectedOutput === '' ? true : actualOutput === expectedOutput);
            results.push({
                sampleIndex: i,
                input: sample.input,
                expectedOutput: sample.output,
                actualOutput: stdout,
                passed,
                errorOutput: stderr || undefined,
                timedOut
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
//# sourceMappingURL=codeRunner.js.map