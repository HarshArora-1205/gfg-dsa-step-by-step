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
exports.ProblemPanelManager = void 0;
const vscode = __importStar(require("vscode"));
const leetcodeMapper_1 = require("../runner/leetcodeMapper");
/**
 * Keeps at most one Webview panel open per problem id, and lets the rest
 * of the extension push run results into an already-open panel instead
 * of tearing it down and rebuilding it (which would lose scroll position).
 */
class ProblemPanelManager {
    constructor(extensionUri) {
        this.extensionUri = extensionUri;
        this.panels = new Map();
        this.customState = new Map();
    }
    show(problem, language, onAction) {
        const existing = this.panels.get(problem.id);
        if (existing) {
            existing.panel.reveal(vscode.ViewColumn.Beside, true);
            existing.panel.webview.html = this.renderHtml(existing.panel.webview, problem, language);
            return;
        }
        const panel = vscode.window.createWebviewPanel('gfgProblem', problem.title, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }, { enableScripts: true, localResourceRoots: [this.extensionUri] });
        panel.webview.html = this.renderHtml(panel.webview, problem, language);
        panel.webview.onDidReceiveMessage((msg) => {
            if (msg?.type === 'run' || msg?.type === 'openInBrowser' || msg?.type === 'markSolved' || msg?.type === 'markUnsolved') {
                onAction(msg.type);
            } else if (msg?.type === 'runCustom') {
                this.customState.set(problem.id, { input: String(msg.input ?? ''), expected: String(msg.expected ?? '') });
                onAction(msg);
            }
        });
        panel.onDidDispose(() => this.panels.delete(problem.id));
        this.panels.set(problem.id, { panel, problem });
    }
    postRunResult(problemId, report) {
        const entry = this.panels.get(problemId);
        entry?.panel.webview.postMessage({ type: 'runResult', report });
    }
    renderHtml(webview, problem, language) {
        const nonce = String(Date.now());
        const savedCustom = this.customState.get(problem.id) ?? { input: '', expected: '' };
        const lcMatch = (0, leetcodeMapper_1.findLeetCodeMatch)(problem);
        const lcBadgeHtml = lcMatch
            ? `<a class="badge" href="${escapeHtml(lcMatch.url)}" style="text-decoration:none;">LeetCode ${lcMatch.id ? '#' + escapeHtml(lcMatch.id) + ': ' : ''}${escapeHtml(lcMatch.title)} ↗</a>`
            : '';
        const samplesHtml = problem.samples
            .map((s, i) => `
        <div class="sample">
          <div class="sample-title">Example ${i + 1}</div>
          <pre><strong>Input:</strong>\n${escapeHtml(s.input)}</pre>
          <pre><strong>Output:</strong>\n${escapeHtml(s.output)}</pre>
          ${s.explanation ? `<pre><strong>Explanation:</strong>\n${escapeHtml(s.explanation)}</pre>` : ''}
        </div>`)
            .join('');
        return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: ${webview.cspSource}; style-src 'unsafe-inline' ${webview.cspSource}; script-src 'nonce-${nonce}';" />
<style>
  :root {
    --accent: #26a6a1;
    --accent-soft: color-mix(in srgb, var(--accent) 16%, transparent);
    --panel: var(--vscode-editorWidget-background, #171b22);
    --panel-border: var(--vscode-editorWidget-border, #303844);
    --muted: var(--vscode-descriptionForeground, #9da7b3);
  }
  body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); max-width: 980px; margin: 0 auto; padding: 28px 28px 48px; line-height: 1.6; }
  h1 { font-size: 1.55em; line-height: 1.25; margin: 0 0 14px; padding-bottom: 14px; border-bottom: 1px solid var(--panel-border); color: var(--vscode-editor-foreground, var(--vscode-foreground)); }
  h1::before { content: ''; display: block; width: 42px; height: 4px; margin-bottom: 12px; border-radius: 2px; background: var(--accent); }
  h3 { color: var(--vscode-textLink-foreground, var(--accent)); font-size: 1em; letter-spacing: .02em; margin: 24px 0 8px; }
  a { color: var(--vscode-textLink-foreground, #4ec9b0); }
  .badge { display:inline-block; padding: 3px 10px; border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent); border-radius: 999px; font-size: 0.78em; margin: 0 6px 4px 0; background: var(--accent-soft); color: var(--vscode-foreground); }
  .badge.difficulty-easy, .badge.difficulty-basic { border-color: #4caf50; background: color-mix(in srgb, #4caf50 18%, transparent); color: #8fda92; }
  .badge.difficulty-medium { border-color: #d6a72c; background: color-mix(in srgb, #d6a72c 18%, transparent); color: #f0ca62; }
  .badge.difficulty-hard { border-color: #e05252; background: color-mix(in srgb, #e05252 18%, transparent); color: #ff9292; }
  .badge.language { border-color: var(--vscode-textLink-foreground, #569cd6); background: color-mix(in srgb, var(--vscode-textLink-foreground, #569cd6) 14%, transparent); }
  .tags { margin: 8px 0 22px; color: var(--muted); }
  .tag { font-size: 0.8em; margin-right: 10px; color: var(--vscode-textLink-foreground, #4ec9b0); }
  .actions { display:flex; flex-wrap:wrap; gap: 9px; margin: 28px 0 20px; padding: 14px 0; border-top: 1px solid var(--panel-border); border-bottom: 1px solid var(--panel-border); }
  button { background: var(--accent); color: #081414; border: 1px solid var(--accent); font-weight: 600; padding: 7px 14px; border-radius: 3px; cursor: pointer; transition: background .15s ease, transform .15s ease; }
  button:hover { background: color-mix(in srgb, var(--accent) 82%, white); }
  button:active { transform: translateY(1px); }
  button.secondary { background: transparent; color: var(--vscode-button-secondaryForeground); border-color: var(--panel-border); }
  button.secondary:hover { background: var(--accent-soft); border-color: var(--accent); }
  .sample { background: var(--panel); border: 1px solid var(--panel-border); border-left: 3px solid var(--accent); border-radius: 4px; padding: 12px 15px; margin-bottom: 12px; }
  .sample-title { color: var(--accent); font-weight: 600; margin-bottom: 8px; }
  pre { white-space: pre-wrap; word-break: break-word; margin: 6px 0; padding: 9px 11px; border-radius: 3px; background: var(--vscode-textCodeBlock-background, #11151b); color: var(--vscode-textPreformat-foreground, var(--vscode-foreground)); font-family: var(--vscode-editor-font-family, monospace); font-size: .92em; }
  #results { margin-top: 20px; }
  #results h3 { color: var(--vscode-foreground); }
  .case-pass { color: var(--vscode-testing-iconPassed, #73c991); }
  .case-fail { color: var(--vscode-testing-iconFailed, #f48771); }
  .case-block { border: 1px solid var(--panel-border); border-left: 3px solid var(--panel-border); border-radius: 3px; padding: 9px 12px; margin-bottom: 9px; background: color-mix(in srgb, var(--panel) 60%, transparent); }
  .custom-box { border: 1px solid var(--panel-border); border-radius: 4px; padding: 12px 15px; margin: 16px 0; background: color-mix(in srgb, var(--panel) 50%, transparent); }
  .custom-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
  .custom-box textarea { width: 100%; box-sizing: border-box; min-height: 70px; background: var(--vscode-input-background, #11151b); color: var(--vscode-input-foreground, var(--vscode-foreground)); border: 1px solid var(--panel-border); border-radius: 3px; padding: 8px; font-family: var(--vscode-editor-font-family, monospace); font-size: .9em; resize: vertical; }
</style>
</head>
<body>
  <h1>${escapeHtml(problem.title)}</h1>
  <span class="badge difficulty difficulty-${problem.difficulty.toLowerCase()}">${escapeHtml(problem.difficulty)}</span>
  <span class="badge language">Language: ${escapeHtml(language)}</span>
  ${lcBadgeHtml}
  <div class="tags">${problem.tags.map((t) => `<span class="tag">#${escapeHtml(t)}</span>`).join('')}</div>

  <div>${problem.descriptionHtml || '<em>No description could be scraped for this problem. Use "Open in Browser" to read it on GfG.</em>'}</div>

  ${problem.constraints ? `<h3>Constraints</h3><pre>${escapeHtml(problem.constraints)}</pre>` : ''}
  ${problem.expectedTimeComplexity || problem.expectedAuxiliarySpace
            ? `<h3>Expected Complexity</h3><pre>${escapeHtml(problem.expectedTimeComplexity ?? '')}${problem.expectedAuxiliarySpace ? '\n' + escapeHtml(problem.expectedAuxiliarySpace) : ''}</pre>`
            : ''}

  ${problem.samples.length ? `<h3>Examples</h3>${samplesHtml}` : ''}

  <div class="actions">
    <button id="runBtn">▶ Run Against Samples</button>
    <button id="openBtn" class="secondary">↗ Copy Code &amp; Open in Browser</button>
    <button id="solvedBtn" class="secondary">✓ Mark as Solved</button>
    <button id="unsolvedBtn" class="secondary">↶ Mark as Unsolved</button>
  </div>

  <div class="custom-box">
    <h3 style="margin-top:0;">Custom Test Case</h3>
    <div class="custom-grid">
      <div>
        <div class="tags" style="margin:0 0 4px;">Custom Stdin</div>
        <textarea id="customInput" placeholder="Paste custom input...">${escapeHtml(savedCustom.input)}</textarea>
      </div>
      <div>
        <div class="tags" style="margin:0 0 4px;">Expected Output (optional)</div>
        <textarea id="customExpected" placeholder="Optional expected stdout...">${escapeHtml(savedCustom.expected)}</textarea>
      </div>
    </div>
    <div style="margin-top:10px;">
      <button id="runCustomBtn" class="secondary">▶ Run Custom Input</button>
    </div>
  </div>

  <div id="results"></div>

<script nonce="${nonce}">
  const vscode = acquireVsCodeApi();
  document.getElementById('runBtn').addEventListener('click', () => vscode.postMessage({ type: 'run' }));
  document.getElementById('openBtn').addEventListener('click', () => vscode.postMessage({ type: 'openInBrowser' }));
  document.getElementById('solvedBtn').addEventListener('click', () => vscode.postMessage({ type: 'markSolved' }));
  document.getElementById('unsolvedBtn').addEventListener('click', () => vscode.postMessage({ type: 'markUnsolved' }));
  document.getElementById('runCustomBtn').addEventListener('click', () => vscode.postMessage({
    type: 'runCustom',
    input: document.getElementById('customInput').value,
    expected: document.getElementById('customExpected').value
  }));

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (msg.type !== 'runResult') return;
    const el = document.getElementById('results');
    const report = msg.report;
    if (report.compileError) {
      el.innerHTML = '<h3>Result</h3><pre class="case-fail">' + escapeHtmlJs(report.compileError) + '</pre>';
      return;
    }
    const total = report.results.length;
    const passed = report.results.filter(r => r.passed).length;
    let html = '<h3>Result: ' + passed + ' / ' + total + ' sample cases passed</h3>';
    report.results.forEach((r, i) => {
      html += '<div class="case-block">';
      html += '<div class="' + (r.passed ? 'case-pass' : 'case-fail') + '">' + (r.passed ? '✓ Passed' : (r.timedOut ? '✗ Timed out' : '✗ Failed')) + ' — Case ' + (i + 1) + '</div>';
      if (!r.passed) {
        html += '<pre><strong>Input:</strong>\\n' + escapeHtmlJs(r.input) + '</pre>';
        html += '<pre><strong>Expected:</strong>\\n' + escapeHtmlJs(r.expectedOutput) + '</pre>';
        html += '<pre><strong>Got:</strong>\\n' + escapeHtmlJs(r.actualOutput) + '</pre>';
        if (r.errorOutput) html += '<pre><strong>Stderr:</strong>\\n' + escapeHtmlJs(r.errorOutput) + '</pre>';
      }
      html += '</div>';
    });
    el.innerHTML = html;
  });

  function escapeHtmlJs(s) {
    const div = document.createElement('div');
    div.innerText = s ?? '';
    return div.innerHTML;
  }
</script>
</body>
</html>`;
    }
}
exports.ProblemPanelManager = ProblemPanelManager;
function escapeHtml(text) {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
//# sourceMappingURL=problemPanel.js.map