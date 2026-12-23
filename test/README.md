# Tests

```
npm test                          # everything
node test/run-all.js runner sim   # only files whose path contains "runner" or "sim"
node test/gfg/runner.test.js      # one file, with every test listed
```

Plain Node 18+, no dependencies, no network, no editor or browser. It works in a
clean clone before `npm install`. `HOME` and the temp folder point at a throw-away
directory. Tests that need `g++`, `gcc`, `javac`/`java`, `python3` or `node` report
SKIP when the tool is missing.

A test written with `knownBug(...)` is correct but the extension does not pass it
yet. It counts as a failure. When the bug is fixed, change it to `test(...)`.

| File | Covers |
| --- | --- |
| `shared/practiceTracker` | problem timer, sessions, pace colours (injected clock) |
| `shared/testCaseUi` | the test-case block of the panel, run under a fake DOM |
| `shared/browserHelper` | payload, URL, helper installation, messages |
| `shared/contentScript` | `browser-helper/`: manifest, and `content.js` against fake editors |
| `shared/windows.sim` | the Windows branches of the shared modules (simulated) |
| `gfg/api` | API response to problem detail, examples to judge input |
| `gfg/solutionFiles` | templates, driver composition, submission code, file creation |
| `gfg/compare` | output comparison, driver detection |
| `gfg/runner` | real compile and run in C++, C, Java, Python, JavaScript |
| `gfg/panelCases` | test-case messages on the extension side |
| `gfg/problemPanel` | panel HTML, escaping, CSP, its script under the fake DOM |
| `gfg/favourites` | favourites in the progress store and the tree |
| `gfg/integration` | the activated extension: every command, settings, open and run |
| `gfg/windows.sim` | compiler lookup, commands and paths on Windows (simulated) |

`shared/` and `support/` contain nothing specific to this extension: the command
prefix and settings section are read from `package.json`. The problems in
`gfg/fixtures/` are made up.

## What is simulated

- **VS Code**: `support/vscode.js` is a small fake of the API.
- **Webview and web pages**: `support/dom.js` is a fake DOM. Layout and real browser
  behaviour are not tested.
- **Windows**: the `windows.sim` files replace `process.platform`, `path`, `os`, the
  file system and `spawn` (`support/win32.js`). They check what the extension would
  start and how it handles typical answers. Nothing is executed on Windows.
