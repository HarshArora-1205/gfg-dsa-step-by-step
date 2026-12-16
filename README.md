# GfG DSA Step-by-Step (`SharmaG88.gfg-dsa-step-by-step`)

Custom Antigravity IDE & VS Code extension for solving [GeeksforGeeks DSA Step-by-Step](https://www.geeksforgeeks.org/explore/dsa-step-by-step) problems locally.

> Independent, unofficial extension for Antigravity IDE & VS Code. Not affiliated with or endorsed by GeeksforGeeks.

## Features

- **Numbered DSA Step-by-Step Topic Order:** Topics follow the structured `geeksforgeeks.org/explore/dsa-step-by-step` sequence (`1. Mathematics`, `2. Recursion`, `3. Bit Magic`, ..., `25. Segment Tree`), and automatically append any new topics discovered on refresh.
- **Easy / Medium / Hard Grouping:** Both the sidebar tree and workspace folders (`gfg-solutions/<Topic>/<Easy|Medium|Hard>/<problem-id>/`) group `School` and `Basic` into `Easy`, alongside `Medium` and `Hard`.
- **Full Runnable C++ Templates:** Combines GfG `class Solution` starter code with `#include <bits/stdc++.h>`, `using namespace std;`, fast I/O, and the problem's `int main()` harness so files compile and run both standalone and via **Run Against Sample Cases**.
- **Clean Browser Submission Copy:** Clicking **Open in Browser to Submit** copies only `class Solution { ... };` (stripping headers and `int main()`) so you can paste directly into GeeksforGeeks.
- **Reliable Topic & Metainfo Fetching:** Normalizes GfG topic tags (fixing `Hashing`, `Two Pointers`, `Sliding Window`, `Segment Tree`) and falls back directly to GfG's `metainfo` API.

## Install on Any Device

### Option 1: One-step installer script
Clone this repo and run the installer for your OS:

**Windows (PowerShell):**
```powershell
git clone https://github.com/SharmaG88/gfg-dsa-step-by-step.git
cd gfg-dsa-step-by-step
.\install.ps1
```

**macOS / Linux:**
```bash
git clone https://github.com/SharmaG88/gfg-dsa-step-by-step.git
cd gfg-dsa-step-by-step
chmod +x install.sh && ./install.sh
```

### Option 2: Install the `.vsix` directly
Download `gfg-dsa-step-by-step-1.1.0.vsix` from this repo and install it via CLI or the Extensions panel (**`...` -> Install from VSIX...**):

```bash
antigravity-ide --install-extension gfg-dsa-step-by-step-1.1.0.vsix
# and/or for VS Code:
code --install-extension gfg-dsa-step-by-step-1.1.0.vsix
```

## Rebuild `.vsix` from source (Windows)

```powershell
.\scripts\build-vsix.ps1
```
