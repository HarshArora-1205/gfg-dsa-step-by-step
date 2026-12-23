"use strict";
/**
 * Loads a problem straight from GfG's public practice API instead of scraping
 * the rendered page. One unauthenticated JSON call returns the statement, the
 * starter code + driver ("harness") for every language the site offers, the
 * argument names/datatypes of the function, and a default test case in the
 * judge's own stdin format. That last part is what makes local sample runs
 * reliable: examples shown as `k = 3, arr[] = [5, 8, 10, 13]` are converted to
 * the stdin the driver really reads (`3\n5 8 10 13`).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.API_DETAIL_VERSION = void 0;
exports.fetchProblemDetailViaApi = fetchProblemDetailViaApi;
exports.buildDetailFromApiResult = buildDetailFromApiResult;
exports.parseExamples = parseExamples;
exports.parseDisplayInput = parseDisplayInput;
exports.valueToStdin = valueToStdin;
exports.argsToStdin = argsToStdin;
exports.htmlToText = htmlToText;
exports.siteLanguageId = siteLanguageId;

const ARG_SEPARATOR = '&!//!&';
/** Bump when the shape of an API-built detail changes, so cached ones get rebuilt. */
exports.API_DETAIL_VERSION = 3;

/** Site language key -> the id this extension uses. */
const SITE_TO_LOCAL_LANG = { cpp: 'cpp', java: 'java', python3: 'python', python: 'python', javascript: 'javascript', c: 'c', csharp: 'csharp' };
const LOCAL_TO_SITE_LANG = { cpp: 'cpp', java: 'java', python: 'python3', javascript: 'javascript', c: 'c', csharp: 'csharp' };
/** The order of the language dropdown on the site. */
const SITE_LANGUAGE_ORDER = ['c', 'cpp', 'java', 'python3', 'csharp', 'javascript'];
const DEFAULT_LANGUAGE_LABELS = { c: 'C', cpp: 'C++ (17)', java: 'Java (21)', python3: 'Python3', csharp: 'C#', javascript: 'JavaScript' };

function siteLanguageId(localId) {
    return LOCAL_TO_SITE_LANG[localId] || localId;
}

async function getJson(url, timeoutMs = 15000) {
    const headers = {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'application/json',
        Referer: 'https://www.geeksforgeeks.org/'
    };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const doFetch = typeof fetch === 'function' ? fetch : require('node-fetch');
        const res = await doFetch(url, { headers, signal: controller.signal });
        if (!res.ok) {
            throw new Error(`GfG API HTTP ${res.status}`);
        }
        return await res.json();
    }
    finally {
        clearTimeout(timer);
    }
}

function decodeEntities(text) {
    return String(text || '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&le;/gi, '≤')
        .replace(/&ge;/gi, '≥')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&rarr;/gi, '->')
        .replace(/&ndash;|&mdash;/gi, '-')
        .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(Number(n)); } catch { return ''; } })
        .replace(/&#x([0-9a-f]+);/gi, (_, n) => { try { return String.fromCodePoint(parseInt(n, 16)); } catch { return ''; } })
        .replace(/&amp;/gi, '&');
}

function htmlToText(html) {
    return decodeEntities(String(html || '')
        .replace(/<img[^>]*>/gi, '')
        .replace(/<sup>\s*([^<]*)\s*<\/sup>/gi, '^$1')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|li|pre|h\d)>/gi, '\n')
        .replace(/<[^>]+>/g, ''))
        .replace(/\u00a0/g, ' ')
        .replace(/\r\n/g, '\n')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/**
 * Pulls the Input/Output/Explanation triples out of a statement. Examples live
 * in <pre> blocks on GfG; only those are searched so that the word "input" in
 * the prose never starts a bogus example (the old scraper's main failure).
 */
function parseExamples(statementHtml) {
    const html = String(statementHtml || '');
    const blocks = [];
    const preRe = /<pre[^>]*>([\s\S]*?)<\/pre>/gi;
    let m;
    while ((m = preRe.exec(html)) !== null) {
        blocks.push(htmlToText(m[1]));
    }
    const examples = [];
    const label = (name) => `(?:^|\\n)[ \\t]*${name}[ \\t]*:?[ \\t]*`;
    const exampleRe = new RegExp(`${label('Input')}([\\s\\S]*?)${label('Output')}([\\s\\S]*?)(?:${label('Explanation')}([\\s\\S]*?))?(?=${label('Input')}|\\n[ \\t]*Example[ \\t]*\\d|$)`, 'gi');
    for (const block of blocks) {
        if (!/\bInput\b/i.test(block) || !/\bOutput\b/i.test(block)) {
            continue;
        }
        exampleRe.lastIndex = 0;
        let ex;
        while ((ex = exampleRe.exec(block)) !== null) {
            const input = (ex[1] || '').trim().replace(/^:\s*/, '');
            const output = (ex[2] || '').trim().replace(/^:\s*/, '');
            if (!output || input.length > 4000 || output.length > 4000) {
                continue;
            }
            examples.push({ input, output, explanation: (ex[3] || '').trim().replace(/^:\s*/, '') || undefined });
            if (examples.length >= 10) {
                return examples;
            }
            if (ex.index === exampleRe.lastIndex) {
                exampleRe.lastIndex += 1;
            }
        }
    }
    return examples;
}

function normalizeArgName(raw) {
    return String(raw || '')
        .replace(/=/g, '')
        .replace(/\[\s*\]/g, '')
        .replace(/[^A-Za-z0-9_]/g, '')
        .toLowerCase();
}

/** Splits `a = 1, arr[] = [1, 2], s = "x, y"` into [{name, value}] at top-level `name =` boundaries. */
function splitNamedPairs(text) {
    const src = String(text || '').replace(/\r\n/g, '\n').trim();
    const pairs = [];
    const starts = [];
    let depth = 0;
    let quote = '';
    for (let i = 0; i < src.length; i += 1) {
        const ch = src[i];
        if (quote) {
            if (ch === '\\') {
                i += 1;
            }
            else if (ch === quote) {
                quote = '';
            }
            continue;
        }
        if (ch === '"') {
            quote = ch;
            continue;
        }
        if (ch === '[' || ch === '(' || ch === '{') {
            depth += 1;
            continue;
        }
        if (ch === ']' || ch === ')' || ch === '}') {
            depth = Math.max(0, depth - 1);
            continue;
        }
        if (depth !== 0) {
            continue;
        }
        const atBoundary = i === 0 || /[\s,;]/.test(src[i - 1]);
        if (!atBoundary) {
            continue;
        }
        const nameMatch = /^([A-Za-z_][\w.]*(?:\s*\[\s*\])*)\s*=(?!=)\s*/.exec(src.slice(i));
        if (nameMatch) {
            starts.push({ index: i, name: nameMatch[1], valueStart: i + nameMatch[0].length });
            i += nameMatch[0].length - 1;
        }
    }
    for (let k = 0; k < starts.length; k += 1) {
        const end = k + 1 < starts.length ? starts[k + 1].index : src.length;
        const value = src.slice(starts[k].valueStart, end).trim().replace(/[,;]\s*$/, '').trim();
        pairs.push({ name: starts[k].name, value });
    }
    return pairs;
}

function stripOuterQuotes(value) {
    const v = String(value ?? '').trim();
    if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) {
        return v.slice(1, -1);
    }
    return v;
}

function isTwoDimensional(datatype) {
    return /2D|MATRIX|GRID/i.test(datatype || '');
}

function isListLike(datatype) {
    const d = String(datatype || '').toUpperCase();
    if (/_NEW$/.test(d) || isTwoDimensional(d)) {
        return false;
    }
    return /ARRAY|LIST|TREE|NODE|VECTOR|STACK|QUEUE/.test(d);
}

/** "{1, 2, 3}" (C-style, used in some statements) -> "[1, 2, 3]". */
function bracesToBrackets(value) {
    const v = String(value ?? '').trim();
    return /^\{[\s\S]*\}$/.test(v) && !/:/.test(v) ? v.replace(/\{/g, '[').replace(/\}/g, ']') : v;
}
function looksCompatible(value, datatype) {
    const d = String(datatype || '').toUpperCase();
    const v = isTwoDimensional(d) || isListLike(d) ? bracesToBrackets(value) : String(value ?? '').trim();
    if (!d) {
        return true;
    }
    if (isTwoDimensional(d)) {
        return /^\[\s*\[/.test(v) || v.includes('\n') || !/^\[/.test(v);
    }
    if (/^(INTEGER|LONG|INT)$/.test(d)) {
        return /^[+-]?\d+$/.test(v);
    }
    if (/^(FLOAT|DOUBLE)$/.test(d)) {
        return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(v);
    }
    if (isListLike(d)) {
        return !/^\[\s*\[/.test(v);
    }
    return true;
}
function parseDisplayInput(inputText, inputFormat) {
    const names = inputFormat?.names || [];
    const datatypes = inputFormat?.datatypes || [];
    if (names.length === 0) {
        return null;
    }
    const text = String(inputText || '').trim();
    const pairs = splitNamedPairs(text);
    let values = null;
    if (pairs.length >= names.length) {
        const byName = new Map();
        for (const pair of pairs) {
            const key = normalizeArgName(pair.name);
            if (!byName.has(key)) {
                byName.set(key, pair.value);
            }
        }
        const wanted = names.map(normalizeArgName);
        if (wanted.every((n) => n && byName.has(n))) {
            values = wanted.map((n) => byName.get(n));
        }
        else if (pairs.length === names.length) {
            values = pairs.map((p) => p.value);
        }
    }
    else if (pairs.length === 0 && names.length === 1 && text) {
        // Single argument shown without a label, e.g. "Input: 145".
        values = [text];
    }
    if (!values) {
        return null;
    }
    values = values.map((v, i) => (/STRING|CHAR/i.test(datatypes[i] || '') && !/ARRAY|2D|LIST/i.test(datatypes[i] || '') ? stripOuterQuotes(v) : String(v).trim()));
    if (!values.every((v, i) => looksCompatible(v, datatypes[i]))) {
        return null;
    }
    return values;
}

/** One argument's display value -> the line(s) the site's driver reads for it. */
/** Inner lists of "[[1, 2], [3]]" -> [["1", "2"], ["3"]]; null when the text is not a list of lists. */
function splitNestedRows(text) {
    const t = String(text || '').trim();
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
            else if (depth > 2)
                return null;
        }
        else if (t[i] === ']') {
            if (depth === 2 && start >= 0) {
                const inner = t.slice(start, i).trim();
                rows.push(inner ? inner.split(',').map((part) => stripOuterQuotes(part)) : []);
            }
            depth -= 1;
        }
    }
    return rows;
}
/**
 * One argument as the judge reads it. `rowStyle` is how the site's own test
 * case writes a 2D argument when that is plain rows instead of "[[..], [..]]":
 * 'rows' (cells separated by spaces) or 'rows-joined' (a row is one word).
 */
function valueToStdin(value, datatype, rowStyle) {
    let v = String(value ?? '').replace(/\r\n/g, '\n').trim();
    if (isTwoDimensional(datatype)) {
        v = bracesToBrackets(v);
        if (rowStyle) {
            const rows = splitNestedRows(v);
            if (rows) {
                return rows.map((cells) => cells.join(rowStyle === 'rows-joined' ? '' : ' ')).join('\n');
            }
        }
        return v;
    }
    if (isListLike(datatype)) {
        v = bracesToBrackets(v);
        const flatBracket = /^\[[^\[\]]*\]$/.test(v);
        if (flatBracket || /->/.test(v)) {
            v = v
                .replace(/^\[|\]$/g, '')
                .replace(/->/g, ' ')
                .split(',')
                .map((part) => stripOuterQuotes(part))
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim();
        }
        return v;
    }
    if (/^(STRING|CHAR|CHARACTER)$/i.test(datatype || '')) {
        return stripOuterQuotes(v);
    }
    return v;
}

function argsToStdin(values, inputFormat) {
    const datatypes = inputFormat?.datatypes || [];
    const rowStyles = inputFormat?.rowStyles || [];
    return (values || []).map((v, i) => valueToStdin(v, datatypes[i], rowStyles[i])).join('\n');
}

function splitArgs(joined) {
    if (joined === null || joined === undefined || joined === '') {
        return [];
    }
    return String(joined).split(ARG_SEPARATOR);
}

function mapDifficulty(raw) {
    const d = String(raw || '').trim().toLowerCase();
    if (d === 'school')
        return 'School';
    if (d === 'basic')
        return 'Basic';
    if (d === 'medium')
        return 'Medium';
    if (d === 'hard')
        return 'Hard';
    return 'Easy';
}

function buildDetailFromApiResult(result, slug, url, sanitizeHtml) {
    const extra = result?.extra || {};
    const userFunc = extra.initial_user_func || {};
    const siteLanguages = extra.problem_languages || {};
    const starterCode = {};
    const testHarness = {};
    const languages = [];
    const siteKeys = [...new Set([...SITE_LANGUAGE_ORDER.filter((k) => userFunc[k] || siteLanguages[k]), ...Object.keys(userFunc)])];
    for (const siteKey of siteKeys) {
        const localId = SITE_TO_LOCAL_LANG[siteKey];
        const entry = userFunc[siteKey];
        if (!localId || !entry) {
            continue;
        }
        if (entry.user_code) {
            starterCode[localId] = entry.user_code;
        }
        if (entry.initial_code) {
            testHarness[localId] = entry.initial_code;
        }
        languages.push({ id: localId, label: siteLanguages[siteKey] || DEFAULT_LANGUAGE_LABELS[siteKey] || siteKey });
    }
    const format = result?.input_format || extra.input_format || {};
    const labels = splitArgs(format.arguments).map((s) => s.trim());
    const datatypes = splitArgs(format.datatype).map((s) => s.trim());
    const inputFormat = datatypes.length
        ? {
            labels: datatypes.map((_, i) => (labels[i] || `arg${i + 1}`).replace(/\s*=\s*$/, '').trim() || `arg${i + 1}`),
            names: datatypes.map((_, i) => normalizeArgName(labels[i] || `arg${i + 1}`)),
            datatypes
        }
        : undefined;
    const multipleTestcase = result?.multiple_testcase === undefined ? true : Boolean(result.multiple_testcase);
    const statementHtml = String(result?.problem_question || '');
    const judgeLines = splitArgs(result?.test_cases);
    if (inputFormat && judgeLines.length === datatypes.length) {
        // Most 2D arguments are given to the judge as "[[1, 2], [3, 4]]", a few as plain rows.
        const rowStyles = datatypes.map((d, i) => {
            const line = String(judgeLines[i] ?? '').trim();
            if (!isTwoDimensional(d) || !line || /^\[/.test(line))
                return null;
            return /[ \t]/.test(line) ? 'rows' : 'rows-joined';
        });
        if (rowStyles.some(Boolean))
            inputFormat.rowStyles = rowStyles;
    }
    const displayArgs = splitArgs(extra.input);
    const defaultCase = judgeLines.length
        ? {
            args: inputFormat && displayArgs.length === inputFormat.datatypes.length ? displayArgs.map((v) => v.trim()) : undefined,
            stdin: judgeLines.join('\n')
        }
        : undefined;
    const samples = parseExamples(statementHtml).map((ex) => {
        const args = inputFormat ? parseDisplayInput(ex.input, inputFormat) : null;
        return {
            input: ex.input,
            output: ex.output,
            explanation: ex.explanation,
            args: args || undefined,
            stdin: args ? argsToStdin(args, inputFormat) : undefined
        };
    });
    const text = htmlToText(statementHtml);
    const constraintsFromText = (() => {
        const idx = text.search(/\bConstraints?\s*:/i);
        if (idx < 0)
            return undefined;
        return text.slice(idx).replace(/^Constraints?\s*:\s*/i, '').split(/\n\s*\n|\bExpected Time Complexity\b|\bCompany Tags\b/i)[0].trim() || undefined;
    })();
    return {
        id: slug,
        title: String(result?.problem_name || slug),
        url: url || `https://www.geeksforgeeks.org/problems/${slug}/1`,
        difficulty: mapDifficulty(result?.difficulty || result?.problem_level_text),
        tags: Array.isArray(result?.tags?.topic_tags) ? result.tags.topic_tags.map((t) => String(t).trim()).filter(Boolean) : [],
        companyTags: Array.isArray(result?.tags?.company_tags) ? result.tags.company_tags.map((t) => String(t).trim()).filter(Boolean) : [],
        descriptionHtml: sanitizeHtml ? sanitizeHtml(statementHtml) : statementHtml,
        constraints: result?.constraints_display || constraintsFromText,
        expectedTimeComplexity: result?.expected_time_complexity ? `Time: ${result.expected_time_complexity}` : undefined,
        expectedAuxiliarySpace: result?.expected_auxiliary_space ? `Space: ${result.expected_auxiliary_space}` : undefined,
        samples,
        defaultCase,
        inputFormat,
        multipleTestcase,
        customInputFormatHtml: result?.custom_input_format ? (sanitizeHtml ? sanitizeHtml(result.custom_input_format) : result.custom_input_format) : undefined,
        languages,
        starterCode,
        testHarness: Object.keys(testHarness).length ? testHarness : undefined,
        accuracy: result?.accuracy || undefined,
        apiVersion: exports.API_DETAIL_VERSION,
        fetchedAt: Date.now()
    };
}

async function fetchProblemDetailViaApi(slug, url, sanitizeHtml) {
    const payload = await getJson(`https://practiceapi.geeksforgeeks.org/api/vr/problems/${encodeURIComponent(slug)}/`);
    const result = payload?.results || payload;
    if (!result || (!result.problem_question && !result.extra)) {
        throw new Error('GfG API returned no problem data');
    }
    return buildDetailFromApiResult(result, slug, url, sanitizeHtml);
}
