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
exports.ensureSolutionFile = ensureSolutionFile;
exports.composeWithHarness = composeWithHarness;
exports.splitHarness = splitHarness;
exports.extractSubmissionCode = extractSubmissionCode;
exports.buildTemplate = buildTemplate;
exports.blankCommentsAndStrings = blankCommentsAndStrings;
exports.hasEntryPoint = hasEntryPoint;
exports.hasCode = hasCode;
exports.usableHarness = usableHarness;
exports.containsHarnessTail = containsHarnessTail;
exports.topLevelClasses = topLevelClasses;
exports.hoistJavaImports = hoistJavaImports;
exports.existingSolutionPath = existingSolutionPath;
const vscode = __importStar(require("vscode"));
const fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
const types_1 = require("../types");
const leetcodeMapper_1 = require("./leetcodeMapper");
const FALLBACK_BOILERPLATE = {
    csharp: (title) => `// ${title}\nclass Solution {\n    // Implement the method described in the problem statement.\n}\n`,
    cpp: (title) => `// ${title}\n// Add your solution inside the class below.\nclass Solution {\n  public:\n    // Implement the method described in the problem statement.\n};\n`,
    c: (title) => `// ${title}\n#include <stdio.h>\n\nint main() {\n    return 0;\n}\n`,
    java: (title) => `// ${title}\npublic class Solution {\n    public static void main(String[] args) {\n        // Read input, solve, print output in the format shown in the examples.\n    }\n}\n`,
    python: (title) => `# ${title}\n# GfG did not provide starter code for this problem (or it wasn't scraped),\n# so read the problem statement in the panel and write your solution below.\n\nif __name__ == "__main__":\n    pass\n`,
    javascript: (title) => `// ${title}\nprocess.stdin.resume();\nprocess.stdin.setEncoding('utf8');\n\nlet inputData = '';\nprocess.stdin.on('data', (d) => (inputData += d));\nprocess.stdin.on('end', () => {\n    // Parse inputData, solve, console.log the output.\n});\n`
};
async function resolveSolutionsRoot() {
    const configuredFolder = vscode.workspace
        .getConfiguration('gfgPractice')
        .get('workspaceStorageFolder', 'gfg-solutions');
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    const root = workspaceFolder
        ? path.join(workspaceFolder.uri.fsPath, configuredFolder)
        : path.join(os.homedir(), configuredFolder);
    await fs.promises.mkdir(root, { recursive: true });
    return root;
}
function normalizeDifficultyFolder(difficulty) {
    const d = String(difficulty || '').trim().toLowerCase();
    if (d === 'hard')
        return 'Hard';
    if (d === 'medium')
        return 'Medium';
    return 'Easy';
}
function sanitizeFolderName(name) {
    return String(name || '')
        .replace(/[<>:"/\\|?*]+/g, '-')
        .trim();
}
function resolveTopicFolder(problem) {
    const firstTag = Array.isArray(problem.tags) && problem.tags.length > 0 ? problem.tags[0] : '';
    return sanitizeFolderName(firstTag) || 'General';
}
async function findOrMigrateProblemDir(root, problemId, preferredDir) {
    if (fs.existsSync(preferredDir)) {
        return preferredDir;
    }
    const difficulties = ['Easy', 'Medium', 'Hard'];
    try {
        const entries = await fs.promises.readdir(root, { withFileTypes: true });
        for (const entry of entries) {
            if (!entry.isDirectory())
                continue;
            for (const diff of difficulties) {
                const candidate = path.join(root, entry.name, diff, problemId);
                if (fs.existsSync(candidate)) {
                    try {
                        await fs.promises.rename(candidate, preferredDir);
                        return preferredDir;
                    }
                    catch {
                        return candidate;
                    }
                }
            }
        }
    }
    catch {
        // Fall back to preferredDir if scanning fails
    }
    return preferredDir;
}
const C_MAIN_SRC = '(?:int|signed|int32_t|auto)\\s+main\\s*\\(';
const C_MAIN_RE = new RegExp(`\\b${C_MAIN_SRC}`);
/**
 * Same text with comments and the insides of string literals replaced by
 * spaces (offsets are unchanged), so that searching for "main" or counting
 * braces is not fooled by a comment such as "// helper class for input".
 */
function blankCommentsAndStrings(source, language) {
    const src = String(source || '');
    const out = src.split('');
    const blank = (from, to) => {
        for (let k = from; k < to && k < out.length; k += 1) {
            if (out[k] !== '\n')
                out[k] = ' ';
        }
    };
    const python = language === 'python';
    let i = 0;
    while (i < src.length) {
        const ch = src[i];
        const next = src[i + 1] || '';
        if (python && ch === '#') {
            const nl = src.indexOf('\n', i);
            const end = nl < 0 ? src.length : nl;
            blank(i, end);
            i = end;
            continue;
        }
        if (!python && ch === '/' && next === '/') {
            const nl = src.indexOf('\n', i);
            const end = nl < 0 ? src.length : nl;
            blank(i, end);
            i = end;
            continue;
        }
        if (!python && ch === '/' && next === '*') {
            const close = src.indexOf('*/', i + 2);
            const end = close < 0 ? src.length : close + 2;
            blank(i, end);
            i = end;
            continue;
        }
        if (python && (src.startsWith('"""', i) || src.startsWith("'''", i))) {
            const quote = src.slice(i, i + 3);
            const close = src.indexOf(quote, i + 3);
            const end = close < 0 ? src.length : close + 3;
            blank(i + 3, end - 3);
            i = end;
            continue;
        }
        if (ch === '"' || ch === "'" || (!python && ch === '`')) {
            let j = i + 1;
            while (j < src.length && src[j] !== ch && (ch === '`' || src[j] !== '\n')) {
                if (src[j] === '\\')
                    j += 1;
                j += 1;
            }
            blank(i + 1, j);
            i = j + 1;
            continue;
        }
        i += 1;
    }
    return out.join('');
}
/** Whether the text contains anything besides comments and whitespace. */
function hasCode(text, language) {
    return blankCommentsAndStrings(text, language).trim() !== '';
}
/** Whether the source has its own entry point that reads the input (a main, a __main__ guard, a stdin reader). */
function hasEntryPoint(source, language) {
    const raw = String(source || '');
    const text = blankCommentsAndStrings(raw, language);
    switch (language) {
        case 'cpp':
        case 'c':
            return C_MAIN_RE.test(text);
        case 'java':
            return /\bstatic\s+void\s+main\s*\(/.test(text);
        case 'csharp':
            return /\bstatic\s+(?:async\s+)?(?:void|int|Task)\s+Main\s*\(/.test(text);
        case 'python': {
            // the string "__main__" itself was blanked: look for the guard outside comments, then confirm its text
            const guard = /^if\s+__name__\s*==\s*['"]/m.exec(text);
            return Boolean(guard) && /^if\s+__name__\s*==\s*['"]__main__['"]/.test(raw.slice(guard.index));
        }
        case 'javascript':
            return /process\.stdin/.test(text) || (/\brequire\s*\(/.test(text) && /require\(\s*['"](?:node:)?(?:readline|fs)['"]\s*\)/.test(raw));
        default:
            return false;
    }
}
/** GfG's driver for this language, unless it is empty or only a comment (some problems ship just "//"). */
function usableHarness(problem, language) {
    const harness = problem?.testHarness?.[language];
    return harness && hasCode(harness, language) ? harness : undefined;
}
/**
 * Whether the file ends with the site's driver, even if it carries no
 * "Driver Code" markers (templates written by older versions don't).
 * Compares the end of the driver with whitespace removed.
 */
function containsHarnessTail(source, harness, language) {
    const squash = (text) => String(text || '').replace(DRIVER_MARKER_LINE_RE, '').replace(/\s+/g, '');
    const { before, after } = splitHarness(harness, language);
    // The part below the user's code is the driver proper. When it is only a line or two
    // ("if __name__ == '__main__': main()"), the part above holds the driver; a short one
    // (just the includes) would match anybody's file, so it has to be substantial.
    let tail = squash(after);
    if (tail.length < 40) {
        tail = squash(before);
        if (tail.length < 120) {
            return false;
        }
    }
    return squash(source).includes(tail.slice(-120));
}
/** Top-level class-like declarations of a Java / C# source: [{ name, start, end }] (end is exclusive). */
function topLevelClasses(source) {
    const text = blankCommentsAndStrings(source);
    const found = [];
    const declRe = /(?:class|interface|enum|record)\s+([A-Za-z_]\w*)/y;
    let depth = 0;
    let pending = null;
    let current = null;
    for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        if (depth === 0 && !pending && /[cier]/.test(ch) && (i === 0 || !/[\w$]/.test(text[i - 1]))) {
            declRe.lastIndex = i;
            const m = declRe.exec(text);
            if (m) {
                pending = { name: m[1], start: text.lastIndexOf('\n', i) + 1 };
                i += m[0].length - 1;
                continue;
            }
        }
        if (ch === ';' && depth === 0) {
            pending = null;
        }
        else if (ch === '{') {
            if (depth === 0 && pending) {
                current = pending;
                pending = null;
            }
            depth += 1;
        }
        else if (ch === '}') {
            depth = Math.max(0, depth - 1);
            if (depth === 0 && current) {
                found.push({ name: current.name, start: current.start, end: i + 1 });
                current = null;
            }
        }
    }
    return found;
}
/** Moves `import x.y;` lines that sit after the first type to the top of a Java source (they are only legal there). */
function hoistJavaImports(source) {
    const text = String(source || '').replace(/\r\n/g, '\n');
    const firstType = topLevelClasses(text)[0];
    if (!firstType) {
        return text;
    }
    const head = text.slice(0, firstType.start);
    const imports = [];
    const rest = text.slice(firstType.start).replace(/^[ \t]*import\s+(?:static\s+)?[\w.]+(?:\.\*)?\s*;[ \t]*\n?/gm, (line) => {
        imports.push(line.trim());
        return '';
    });
    if (imports.length === 0) {
        return text;
    }
    const known = new Set(head.split('\n').map((l) => l.trim()));
    const extra = imports.filter((line, i) => !known.has(line) && imports.indexOf(line) === i);
    return `${extra.join('\n')}${extra.length ? '\n' : ''}${head}${rest}`;
}
function injectFastIo(code) {
    if (/\bsync_with_stdio\b/.test(code) || /\b(scanf|printf|gets)\b/.test(code)) {
        return code;
    }
    return code.replace(new RegExp(`(${C_MAIN_SRC}[^)]*\\)\\s*(?:->\\s*int\\s*)?\\{\\s*\\r?\\n)`), '$1    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n');
}
function extractInnerCppClass(code) {
    const trimmed = String(code || '').trim();
    if (!trimmed)
        return '';
    // Strip leading #include / using namespace std if extractEditorContent returned full file
    return trimmed
        .replace(/^\s*#include[^\r\n]*\r?\n/gm, '')
        .replace(/^\s*using\s+namespace\s+std;\s*\r?\n?/gm, '')
        .trim();
}
const USER_CODE_MARKER_RE = /^[ \t]*(?:\/\/|#)[ \t]*(?:\/\/)?[ \t]*Position this line where user code will be pasted\.?[ \t]*\r?\n?/m;
const DRIVER_REGION_RE = /^[ \t]*(?:\/\/|#)[ \t]*\{[ \t]*Driver Code Starts[\s\S]*?^[ \t]*(?:\/\/|#)[ \t]*\}[ \t]*Driver Code Ends[ \t]*\r?\n?/gm;
const DRIVER_MARKER_LINE_RE = /^[ \t]*(?:\/\/|#)[ \t]*[{}][ \t]*Driver Code (?:Starts|Ends)\.?[ \t]*\r?\n?/gm;
/**
 * Splits GfG's driver into the part that goes above the user's code and the
 * part that goes below it. The site marks the spot with a comment; when it
 * doesn't, the split point depends on the language.
 */
function splitHarness(harness, language) {
    const text = String(harness || '').replace(/\r\n/g, '\n');
    const marker = USER_CODE_MARKER_RE.exec(text);
    if (marker) {
        return { before: text.slice(0, marker.index), after: text.slice(marker.index + marker[0].length) };
    }
    if (language === 'cpp' || language === 'c') {
        const main = new RegExp(`^[ \\t]*${C_MAIN_SRC}`, 'm').exec(text);
        if (main) {
            return { before: text.slice(0, main.index), after: text.slice(main.index) };
        }
    }
    if (language === 'python') {
        const main = /^if\s+__name__\s*==\s*['"]__main__['"]\s*:/m.exec(text);
        if (main) {
            return { before: text.slice(0, main.index), after: text.slice(main.index) };
        }
        // A driver that runs at module level: imports and definitions stay above the
        // user's code, the statements that read the input and call it go below.
        const lines = text.split('\n');
        const isDefinition = (line) => /^(?:import\s|from\s|def\s|class\s|async\s+def\s|@)/.test(line);
        const isTopLevelStatement = (line) => /^\S/.test(line) && !/^#/.test(line) && !/^[)\]}]/.test(line);
        let lastDefinition = -1;
        lines.forEach((line, i) => {
            if (/^(?:def\s|class\s|async\s+def\s|@)/.test(line))
                lastDefinition = i;
        });
        for (let i = lastDefinition + 1; i < lines.length; i += 1) {
            if (isTopLevelStatement(lines[i]) && !isDefinition(lines[i])) {
                return { before: i > 0 ? `${lines.slice(0, i).join('\n')}\n` : '', after: lines.slice(i).join('\n') };
            }
        }
    }
    // Java, JavaScript, C#: declarations can follow the driver, so the user's code goes last.
    return { before: text, after: '' };
}
/**
 * Puts the user's code into GfG's driver so the result is a complete program.
 * With `markers`, the driver parts are wrapped in the site's familiar
 * "Driver Code Starts / Ends" comments, which is also how the submission code
 * is later told apart from the driver.
 */
function composeWithHarness(harness, userCode, language, options) {
    const markers = options?.markers !== false;
    const comment = language === 'python' ? '#' : '//';
    let { before, after } = splitHarness(harness, language);
    // Some drivers already carry the site's markers; nested ones would leave a stray line in the submission.
    before = before.replace(DRIVER_MARKER_LINE_RE, '');
    after = after.replace(DRIVER_MARKER_LINE_RE, '');
    if (language === 'java') {
        // The file is Solution.java, so the driver class must not be public.
        before = before.replace(/^([ \t]*)public\s+((?:final\s+)?class\s+)/gm, '$1$2');
        after = after.replace(/^([ \t]*)public\s+((?:final\s+)?class\s+)/gm, '$1$2');
    }
    if ((language === 'cpp') && !/#include/.test(before)) {
        before = `#include <bits/stdc++.h>\nusing namespace std;\n\n${before}`;
    }
    if (language === 'cpp' && options?.fastIo && !/\b(scanf|printf|gets)\b/.test(before)) {
        after = injectFastIo(after);
    }
    const wrap = (text, opener) => {
        const body = text.replace(/^\s*\n/, '').trimEnd();
        if (!body)
            return '';
        return markers ? `${comment}{ ${opener}\n${body}\n${comment} } Driver Code Ends\n` : `${body}\n`;
    };
    const parts = [wrap(before, 'Driver Code Starts'), `${String(userCode || '').replace(/\r\n/g, '\n').trim()}\n`, wrap(after, 'Driver Code Starts.')].filter(Boolean);
    const composed = parts.join('\n');
    // A code-only Java file may start with imports; they must come before the driver's classes.
    return language === 'java' && !markers ? hoistJavaImports(composed) : composed;
}
function buildCppTemplate(problem) {
    const rawStarter = extractInnerCppClass(problem.starterCode?.cpp ?? '');
    const userClass = rawStarter || `class Solution {\n  public:\n    // code here\n};`;
    const rawHarness = usableHarness(problem, 'cpp');
    if (rawHarness && hasEntryPoint(rawHarness, 'cpp')) {
        return composeWithHarness(rawHarness, userClass, 'cpp', { markers: true, fastIo: true });
    }
    return `#include <bits/stdc++.h>\nusing namespace std;\n\n// ${problem.title}\n${userClass}\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    Solution obj;\n    return 0;\n}\n`;
}
/** A complete, runnable file for any language: the site's starter code inside the site's driver. */
function buildTemplate(problem, language) {
    const starter = problem.starterCode?.[language];
    if (starter && hasEntryPoint(starter, language)) {
        // "Write the whole program" problems: the starter already has its own main.
        return `${String(starter).replace(/\r\n/g, '\n').trimEnd()}\n`;
    }
    if (language === 'cpp') {
        return buildCppTemplate(problem);
    }
    const harness = usableHarness(problem, language);
    if (starter && harness) {
        return composeWithHarness(harness, starter, language, { markers: true });
    }
    if (starter) {
        return `${String(starter).trimEnd()}\n`;
    }
    return FALLBACK_BOILERPLATE[language](problem.title);
}
/**
 * The part of a solution file that gets pasted into the site's editor: the
 * user's code without the driver around it.
 */
function extractSubmissionCode(fullCode, language, problem) {
    // The "LeetCode: <url>" line put on top of a file is a note for the user, not part of the answer.
    const source = String(fullCode || '').replace(/\r\n/g, '\n')
        .replace(/^[ \t]*(?:\/\/|#)[ \t]*LeetCode:[ \t]*https?:\/\/leetcode\.com\/[^\n]*\n?/m, '');
    if (hasEntryPoint(problem?.starterCode?.[language] ?? '', language)) {
        // "Write the whole program" problems: the whole file is the answer.
        return fullCode;
    }
    DRIVER_REGION_RE.lastIndex = 0;
    if (DRIVER_REGION_RE.test(source)) {
        DRIVER_REGION_RE.lastIndex = 0;
        const stripped = source.replace(DRIVER_REGION_RE, '').replace(DRIVER_MARKER_LINE_RE, '').trim();
        if (stripped)
            return `${stripped}\n`;
    }
    const harness = usableHarness(problem, language);
    let body = source;
    let removedDriverHead = false;
    if (harness) {
        const { before } = splitHarness(harness, language);
        const head = before.trim();
        const at = head && hasCode(head, language) ? body.indexOf(head) : -1;
        if (at >= 0 && at < 400) {
            body = body.slice(0, at) + body.slice(at + head.length);
            removedDriverHead = true;
        }
    }
    // Only cut a file apart when we can tell which part is the site's driver.
    const recognised = removedDriverHead || Boolean(harness && containsHarnessTail(source, harness, language));
    if (language === 'cpp' || language === 'c') {
        if (language === 'c' && !recognised) {
            return fullCode;
        }
        const mainMatch = new RegExp(`\\n[ \\t]*${C_MAIN_SRC}`).exec(blankCommentsAndStrings(body));
        if (!mainMatch) {
            return fullCode;
        }
        let head = body.slice(0, mainMatch.index).replace(/^\s*\/\/\s*(?:Problem|URL|Difficulty):[^\n]*\n?/gm, '');
        if (!removedDriverHead && language === 'cpp') {
            head = head
                .replace(/^\s*#include[^\n]*\n/gm, '')
                .replace(/^\s*using\s+namespace\s+std;\s*\n?/gm, '');
        }
        head = head.trim();
        return head ? `${head}\n` : fullCode;
    }
    if (language === 'python') {
        const main = /^if\s+__name__\s*==\s*['"]__main__['"]\s*:/m.exec(body);
        if (!main) {
            return removedDriverHead && body.trim() ? `${body.trim()}\n` : fullCode;
        }
        const head = body.slice(0, main.index).trim();
        // A file whose only code sits under the guard (nothing but comments above it) is sent whole.
        return head && (recognised || hasCode(head, 'python')) ? `${head}\n` : fullCode;
    }
    if (language === 'java' || language === 'csharp') {
        // Drop the class that holds main (the driver); imports, helper classes and Solution stay.
        const blanked = blankCommentsAndStrings(body);
        const mainRe = language === 'java' ? /\bstatic\s+void\s+main\s*\(/ : /\bstatic\s+(?:async\s+)?(?:void|int|Task)\s+Main\s*\(/;
        const mainAt = blanked.search(mainRe);
        if (mainAt >= 0) {
            const classes = topLevelClasses(body);
            const driver = classes.find((c) => mainAt >= c.start && mainAt < c.end);
            if (driver && classes.length > 1) {
                const rest = (body.slice(0, driver.start) + body.slice(driver.end)).trim();
                if (rest)
                    return `${rest}\n`;
            }
            return fullCode;
        }
    }
    return removedDriverHead && body.trim() ? `${body.trim()}\n` : fullCode;
}
const PLACEHOLDER_SKELETON_LINE = /^(?:#include\s*<[^>]+>|using\s+namespace\s+std\s*;|class\s+Solution\s*\{?|public\s*:|\{|\}\s*;?|int\s+main\s*\([^)]*\)\s*\{?|ios(?:_base)?::sync_with_stdio\([^)]*\)\s*;|cin\.tie\([^)]*\)\s*;|Solution\s+\w+\s*;|return\s+0\s*;)$/;
/**
 * A placeholder written by this extension that the user has not typed into:
 * it carries one of the placeholder comments and no code beyond the empty
 * skeleton. Anything else is the user's work and is left alone.
 */
function isUntouchedPlaceholder(existing) {
    const marked = existing.includes('Solution written for GfG Practice extension.') ||
        existing.includes('CPP Practice extension.') ||
        existing.includes('// Implement the method described in the problem statement.');
    if (!marked) {
        return false;
    }
    return blankCommentsAndStrings(existing)
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .every((line) => PLACEHOLDER_SKELETON_LINE.test(line));
}
function solutionFileName(problem, language) {
    const ext = types_1.LANGUAGE_FILE_EXT[language];
    return language === 'java' ? 'Solution.java' : (language === 'csharp' ? 'Solution.cs' : `${problem.id}.${ext}`);
}
/**
 * Ensures a solution file exists for (problem, language), creating it from
 * GfG's own starter code + main() harness when available, or full runnable boilerplate otherwise.
 * Solutions are organized directly under <gfg-solutions>/<problem.id>/.
 * Returns the file's absolute path without overwriting an existing file,
 * so the user's in-progress work is never clobbered by re-opening a problem.
 */
async function ensureSolutionFile(problem, language) {
    const root = await resolveSolutionsRoot();
    const fileName = solutionFileName(problem, language);
    const preferredDir = path.join(root, problem.id);
    const problemDir = await findOrMigrateProblemDir(root, problem.id, preferredDir);
    await fs.promises.mkdir(problemDir, { recursive: true });
    const filePath = path.join(problemDir, fileName);
    const lcMatch = (0, leetcodeMapper_1.findLeetCodeMatch)(problem);
    const buildContent = () => (0, leetcodeMapper_1.prependLeetCodeCommentIfMissing)(buildTemplate(problem, language), lcMatch, language);
    let exists = true;
    try {
        await fs.promises.access(filePath, fs.constants.F_OK);
    }
    catch (err) {
        if (err?.code !== 'ENOENT') {
            throw err; // unreadable is not the same as missing: never write over it
        }
        exists = false;
    }
    if (!exists) {
        try {
            // 'wx' fails instead of overwriting if the file appeared in the meantime
            await fs.promises.writeFile(filePath, buildContent(), { encoding: 'utf-8', flag: 'wx' });
        }
        catch (err) {
            if (err?.code !== 'EEXIST')
                throw err;
        }
        return filePath;
    }
    try {
        const bytes = await fs.promises.readFile(filePath);
        const existing = bytes.toString('utf-8');
        if (language === 'cpp' && isUntouchedPlaceholder(existing)) {
            await fs.promises.writeFile(filePath, buildContent(), 'utf-8');
        }
        else if (lcMatch && existing.trim() && Buffer.from(existing, 'utf-8').equals(bytes)) {
            // The user's code is kept; only the "LeetCode:" line is added on top when it is missing.
            // (A file that is empty or not UTF-8 text is left exactly as it is.)
            const updated = (0, leetcodeMapper_1.prependLeetCodeCommentIfMissing)(existing, lcMatch, language);
            if (updated !== existing) {
                await fs.promises.writeFile(filePath, updated, 'utf-8');
            }
        }
    }
    catch {
        // could not read it: leave it alone
    }
    return filePath; // already exists - don't touch the user's code
}
/** Path of the solution file for (problem, language) if the user already has one; nothing is created. */
async function existingSolutionPath(problem, language) {
    if (!types_1.LANGUAGE_FILE_EXT[language] || !problem?.id) {
        return undefined;
    }
    try {
        const root = await resolveSolutionsRoot();
        const preferredDir = path.join(root, problem.id);
        const problemDir = await findOrMigrateProblemDir(root, problem.id, preferredDir);
        const filePath = path.join(problemDir, solutionFileName(problem, language));
        return fs.existsSync(filePath) ? filePath : undefined;
    }
    catch {
        return undefined;
    }
}
//# sourceMappingURL=solutionFiles.js.map
