# Secure Coding Assistant - VS Code Extension

A Visual Studio Code extension that detects security anti-patterns in your code using Semgrep and suggests fixes inline as you develop. Built as part of the DSCI internship project.

## What It Does

This extension monitors your code files and automatically scans them for common security vulnerabilities every time you save, or across your entire workspace on demand. Detected issues appear as red and yellow underlines in the editor and are listed in the Problems panel with detailed descriptions including MITRE ATT&CK mappings.

## Supported Languages

- JavaScript
- TypeScript
- Python
- Java
- PHP

## Design Philosophy

Early versions of these rules relied on matching variable names (e.g. flagging anything named `api_key` or `password`) and a narrow list of specific framework methods (e.g. only `request.args.get()`). This produced both false positives (flagging harmless variables with suspicious names) and false negatives (missing real vulnerabilities that didn't match the exact hardcoded pattern).

Every rule in this project has since been rebuilt to mirror techniques used in Semgrep's own official registry rules:

- **Hardcoded secrets** are detected via entropy analysis on the actual assigned value, not the variable's name, the same technique documented in Semgrep's own examples for this problem.
- **eval() injection** flags any non-literal argument, following Semgrep's own official testing documentation, rather than guessing based on variable naming.
- **SQL injection sources** are broadened to recognize any access on a request-like object, matching Semgrep's real Pyramid framework rule, rather than enumerating specific methods. Sinks remain narrowly scoped to genuine database execute calls specifically to avoid the false-positive failure mode documented in a real GitHub issue against Semgrep's own Express SQL injection rule, where overly broad sources caused unrelated log statements to be flagged.
- **Missing auth detection** is explicit about its own limitation: detecting custom, organization-specific middleware names is inherently codebase-specific, a limitation also documented by third-party Semgrep rule authors, not something a generic rule can solve.

Each of these design decisions is backed by a real, verifiable source, either Semgrep's official rule registry, their public documentation, or a GitHub issue, rather than invented heuristics. See the Known Semgrep Limitations section below for specific bugs encountered and worked around during development.

## Security Issues Detected

### 1. Hardcoded Secrets (entropy-based)
Detects API keys, passwords, and tokens by measuring the randomness of the assigned string value, independent of how the variable is named.
- MITRE ATT&CK: T1552.001 | Credential Access | Credentials In Files
- No auto-fix scope assumption on variable naming: fix suggests `process.env.<INFERRED_NAME>` based on the actual variable name in code

### 2. eval() Injection
Flags any eval() call where the argument is not a hardcoded string literal, since safety cannot be proven for any other case.
- MITRE ATT&CK: T1059 | Execution | Command and Scripting Interpreter
- Auto-fix available: replaces with JSON.parse() (JS/TS) or recommends ast.literal_eval() (Python)

### 3. SQL Injection (taint tracking)
Traces values from any access on a request-like object through to database execute calls, recognizing parameterized queries as safe.
- MITRE ATT&CK: T1190 | Initial Access | Exploit Public-Facing Application
- No auto-fix, remediation guidance shown with the diagnostic

### 4. Missing Authentication Middleware
Detects common Express.js route definition styles (function, arrow function, async variants, app/router objects) on sensitive paths (`/admin`, `/api`, `/account`, etc.) with no middleware argument.
- MITRE ATT&CK: T1078 | Initial Access | Valid Accounts
- No auto-fix; rule documents its own scope limitation directly in its metadata

### 5. Weak Cryptography (taint tracking, Java) / Static (PHP)
Detects MD5 used specifically to hash password-like values in Java (taint-tracked, ignores MD5 used for checksums), and any MD5 use in PHP.
- MITRE ATT&CK: T1600 | Defense Evasion | Weaken Encryption
- Auto-fix available: SHA-256 (Java), password_hash() (PHP)

## Known Semgrep Limitations Encountered

While rebuilding these rules against Semgrep's own documented examples, two real upstream issues were found and worked around:

1. **`pattern-not` with a string literal wildcard does not behave as documented.** Semgrep's own official eval-detection example uses `pattern-not: eval("...")` to exclude literal calls, but this was found to match everything indiscriminately, a behavior also independently reported on Semgrep's GitHub issues. Worked around using `metavariable-regex` on the raw captured text instead.
2. **Python and JavaScript capture string literal metavariables differently.** JavaScript captures the full literal including quotes; Python captures only the inner content. This required separate (but behaviorally equivalent) regex logic per language to correctly distinguish literal arguments from variables.
3. **Broad taint sources can produce unrelated false positives if sinks aren't kept narrow.** Documented in a real GitHub issue against Semgrep's own Express SQL injection rule, where a log statement was flagged as SQL injection simply for containing the word "delete" and touching request data. This project's SQL injection rules are verified with a regression test mirroring that exact scenario.

## Features

- Automatic scan on every file save
- Workspace-wide scan via Command Palette ("Secure Assistant: Scan Entire Workspace")
- Manual single-file scan via Command Palette
- Red and yellow squiggly underlines on flagged lines, grouped by file for workspace scans
- One-click auto-fix via lightbulb icon, with safety checks (bracket-balance validation, no-op detection, stale-document detection) before any fix is applied
- Automatic rescan after applying a fix
- Automatic Semgrep path detection across Microsoft Store Python, standard Python installs, and Unix paths
- Subprocess execution via `execFile` with an argument array (not a shell-interpreted string), avoiding command injection risk in the scanner invocation itself

## Project Structure
secure-coding-assistant/

├── rules/

│   ├── hardcoded-secrets.yml    # Entropy-based secret detection, all 5 languages

│   ├── injection.yml            # eval() and SQL injection (JS/TS/Python)

│   ├── missing-auth.yml         # Missing authentication middleware

│   ├── java-security.yml        # Java SQL injection, weak crypto

│   └── php-security.yml         # PHP SQL injection, weak crypto, eval

├── extension.js                 # Main extension logic

├── package.json                 # Extension manifest

├── test-insecure.js             # JavaScript test cases (vulnerable + safe + regression)

├── test-insecure.ts             # TypeScript test cases

├── InsecureCode.java             # Java test cases

├── test-insecure.php            # PHP test cases

├── test-insecure.py              # Python test cases (realistic Flask app)

└── README.md                    # This file
## Setup Instructions

### Prerequisites

- Visual Studio Code 1.80 or higher
- Node.js LTS from https://nodejs.org
- Python 3.x from https://python.org
- Semgrep installed via pip: `pip install semgrep`

### Installation Steps

1. Clone the repository
git clone https://github.com/yourusername/secure-coding-assistant.git

cd secure-coding-assistant

2. Install dependencies
npm install

3. Open the project in VS Code and press F5 to launch the Extension Development Host

## How to Use

1. Open any supported file in the Extension Development Host window
2. Press Ctrl+S to scan the current file, or run "Secure Assistant: Scan Entire Workspace" from the Command Palette
3. Check the Problems panel (Ctrl+Shift+M) for detected issues
4. Click on a flagged line, press Ctrl+. (or click the lightbulb), and select the fix option where available
5. The extension automatically rescans after a fix is applied

## What Would Be Needed to Scale Further

1. Support for additional languages (Go, Ruby, C#)
2. Integration with the Semgrep public rules registry for broader community-vetted coverage
3. AI-assisted contextual verification of findings (explored, currently on hold pending GPU/hardware availability) to reduce reliance on either narrow naming heuristics or overly broad structural matching, for cases neither approach can fully resolve
4. Scan history and metrics dashboard
5. CI/CD pipeline integration to block pull requests on critical findings
6. Publishing to the VS Code Marketplace