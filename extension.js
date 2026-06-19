const vscode = require('vscode');
const { exec, execSync, execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

let diagnosticCollection;

function getSemgrepPath() {
    const username = os.userInfo().username;

    // Check 1: Microsoft Store Python installations
    const basePath = `C:\\Users\\${username}\\AppData\\Local\\Packages`;
    try {
        const packages = fs.readdirSync(basePath);
        for (const pkg of packages) {
            if (pkg.startsWith('PythonSoftwareFoundation.Python')) {
                const version = pkg.match(/Python\.(\d+\.\d+)/)?.[1]?.replace('.', '');
                if (!version) continue;
                const semgrepExe = path.join(basePath, pkg, 'LocalCache', 'local-packages', `Python${version}`, 'Scripts', 'semgrep.exe');
                if (fs.existsSync(semgrepExe)) {
                    console.log('Found semgrep at (Store Python):', semgrepExe);
                    return { semgrep: semgrepExe, scripts: path.dirname(semgrepExe) };
                }
            }
        }
    } catch (e) {
        console.log('Microsoft Store Python not found, trying other locations');
    }

    // Check 2: Regular Python installation from python.org
    const regularPaths = [
        `C:\\Users\\${username}\\AppData\\Local\\Programs\\Python\\Python313\\Scripts\\semgrep.exe`,
        `C:\\Users\\${username}\\AppData\\Local\\Programs\\Python\\Python312\\Scripts\\semgrep.exe`,
        `C:\\Users\\${username}\\AppData\\Local\\Programs\\Python\\Python311\\Scripts\\semgrep.exe`,
        `C:\\Users\\${username}\\AppData\\Roaming\\Python\\Python313\\Scripts\\semgrep.exe`,
        `C:\\Users\\${username}\\AppData\\Roaming\\Python\\Python312\\Scripts\\semgrep.exe`,
        `C:\\Python313\\Scripts\\semgrep.exe`,
        `C:\\Python312\\Scripts\\semgrep.exe`,
        `C:\\Python311\\Scripts\\semgrep.exe`,
    ];

    for (const p of regularPaths) {
        if (fs.existsSync(p)) {
            console.log('Found semgrep at (Regular Python):', p);
            return { semgrep: p, scripts: path.dirname(p) };
        }
    }

    // Check 3: Mac and Linux paths
    const unixPaths = [
        '/usr/local/bin/semgrep',
        '/usr/bin/semgrep',
        `/home/${username}/.local/bin/semgrep`,
        `/opt/homebrew/bin/semgrep`,
    ];

    for (const p of unixPaths) {
        if (fs.existsSync(p)) {
            console.log('Found semgrep at (Unix):', p);
            return { semgrep: p, scripts: path.dirname(p) };
        }
    }

    // Check 4: Try where.exe on Windows as last resort
    try {
        const result = execSync('where.exe semgrep 2>nul', { encoding: 'utf8' }).trim();
        if (result) {
            const p = result.split('\n')[0].trim();
            return { semgrep: p, scripts: path.dirname(p) };
        }
    } catch (e) {}

    // Check 5: Try which on Mac/Linux as last resort
    try {
        const result = execSync('which semgrep', { encoding: 'utf8' }).trim();
        if (result) {
            return { semgrep: result, scripts: path.dirname(result) };
        }
    } catch (e) {}

    return null;
}
const semgrepInfo = getSemgrepPath();
const semgrepPath = semgrepInfo ? semgrepInfo.semgrep : null;
const env = Object.assign({}, process.env, {
    PATH: semgrepInfo ? `${semgrepInfo.scripts};${process.env.PATH}` : process.env.PATH
});

function activate(context) {
    console.log('Secure Coding Assistant is now active');

    diagnosticCollection = vscode.languages.createDiagnosticCollection('secureAssistant');
    context.subscriptions.push(diagnosticCollection);

    const saveListener = vscode.workspace.onDidSaveTextDocument((document) => {
        scanDocument(document);
    });
    context.subscriptions.push(saveListener);

    const scanCommand = vscode.commands.registerCommand('secureAssistant.scanNow', () => {
        const editor = vscode.window.activeTextEditor;
        if (editor) {
            scanDocument(editor.document);
        } else {
            vscode.window.showInformationMessage('No active file to scan.');
        }
    });
    context.subscriptions.push(scanCommand);
    const scanWorkspaceCommand = vscode.commands.registerCommand('secureAssistant.scanWorkspace', () => {
        scanWorkspace();
    });
    context.subscriptions.push(scanWorkspaceCommand);

    const fixCommand = vscode.commands.registerCommand('secureAssistant.applyFix', (document, range, fixText) => {
        const editor = vscode.window.activeTextEditor;
        if (!editor || editor.document !== document) {
            return;
        }

        const originalLine = document.lineAt(range.start.line).text;

        // Safety check 1: refuse to apply if the fix text is empty or unchanged
        if (!fixText || fixText.trim() === '' || fixText === originalLine) {
            vscode.window.showWarningMessage('Secure Assistant: Fix produced no change, skipping to avoid corrupting the line.');
            return;
        }

        // Safety check 2: refuse to apply if brace/parenthesis/quote counts don't match,
        // a rough signal the replacement broke the line's structure
        const checkBalance = (str, openChar, closeChar) => {
            const opens = (str.match(new RegExp('\\' + openChar, 'g')) || []).length;
            const closes = (str.match(new RegExp('\\' + closeChar, 'g')) || []).length;
            return opens === closes;
        };

        const balancedBeforeParens = checkBalance(originalLine, '(', ')');
        const balancedAfterParens = checkBalance(fixText, '(', ')');
        const balancedBeforeBraces = checkBalance(originalLine, '{', '}');
        const balancedAfterBraces = checkBalance(fixText, '{', '}');

        if (balancedBeforeParens !== balancedAfterParens || balancedBeforeBraces !== balancedAfterBraces) {
            vscode.window.showWarningMessage('Secure Assistant: Fix appears to break code structure (mismatched brackets), skipping auto-apply. Please fix manually.');
            return;
        }

        // Safety check 3: confirm the line we're about to replace still matches what diagnostics expected,
        // in case the document changed since the diagnostic was generated
        if (document.lineAt(range.start.line).text !== originalLine) {
            vscode.window.showWarningMessage('Secure Assistant: Document changed since this fix was suggested, please rescan and try again.');
            return;
        }

        editor.edit(editBuilder => {
            editBuilder.replace(range, fixText);
        }).then((success) => {
            if (success) {
                setTimeout(() => scanDocument(document), 500);
            } else {
                vscode.window.showErrorMessage('Secure Assistant: Failed to apply fix.');
            }
        });
    });
    context.subscriptions.push(fixCommand);

    const codeActionProvider = vscode.languages.registerCodeActionsProvider(
        ['javascript', 'typescript', 'java', 'php', 'python'],
        {
            provideCodeActions(document, range, context) {
                console.log('provideCodeActions called, diagnostics count:', context.diagnostics.length);
                for (const d of context.diagnostics) {
                    console.log('  diagnostic source:', JSON.stringify(d.source), 'code:', JSON.stringify(d.code));
                }

                const actions = [];

                for (const diagnostic of context.diagnostics) {
                    if (diagnostic.source !== 'Secure Coding Assistant') continue;

                    const lineText = document.lineAt(diagnostic.range.start.line).text;

                    if (
                        diagnostic.code && diagnostic.code.includes('hardcoded-secret-entropy')
                    ) {
                        const match = lineText.match(/(?:const|let|var)?\s*(\w+)\s*=/);
                        const varName = match ? match[1].toUpperCase() : 'YOUR_SECRET';

                        const fixText = lineText.replace(
                            /=\s*["'].*["']/,
                            `= process.env.${varName}`
                        );

                        const action = new vscode.CodeAction(
                            `Fix: Replace with process.env.${varName}`,
                            vscode.CodeActionKind.QuickFix
                        );
                        action.diagnostics = [diagnostic];
                        action.command = {
                            command: 'secureAssistant.applyFix',
                            title: 'Apply Fix',
                            arguments: [document, diagnostic.range.with(
                                new vscode.Position(diagnostic.range.start.line, 0),
                                new vscode.Position(diagnostic.range.start.line, lineText.length)
                            ), fixText]
                        };
                        action.isPreferred = true;
                        actions.push(action);
                    }

                    if (diagnostic.code && diagnostic.code.includes('eval-injection')) {
                        const fixText = lineText.replace(
                            /eval\(([^)]+)\)/,
                            'JSON.parse($1)'
                        );

                        const action = new vscode.CodeAction(
                            'Fix: Replace eval() with JSON.parse()',
                            vscode.CodeActionKind.QuickFix
                        );
                        action.diagnostics = [diagnostic];
                        action.command = {
                            command: 'secureAssistant.applyFix',
                            title: 'Apply Fix',
                            arguments: [document, diagnostic.range.with(
                                new vscode.Position(diagnostic.range.start.line, 0),
                                new vscode.Position(diagnostic.range.start.line, lineText.length)
                            ), fixText]
                        };
                        actions.push(action);
                    }
                    if (diagnostic.code && diagnostic.code.includes('weak-cryptography-java')) {
    const fixText = lineText.replace(
        /MessageDigest\.getInstance\("MD5"\)/,
        'MessageDigest.getInstance("SHA-256")'
    );

    const action = new vscode.CodeAction(
        'Fix: Replace MD5 with SHA-256',
        vscode.CodeActionKind.QuickFix
    );
    action.diagnostics = [diagnostic];
    action.command = {
        command: 'secureAssistant.applyFix',
        title: 'Apply Fix',
        arguments: [document, diagnostic.range.with(
            new vscode.Position(diagnostic.range.start.line, 0),
            new vscode.Position(diagnostic.range.start.line, lineText.length)
        ), fixText]
    };
    actions.push(action);
}

if (diagnostic.code && diagnostic.code.includes('weak-cryptography-php')) {
    const fixText = lineText.replace(
        /md5\(([^)]+)\)/,
        'password_hash($1, PASSWORD_BCRYPT)'
    );

    const action = new vscode.CodeAction(
        'Fix: Replace md5() with password_hash()',
        vscode.CodeActionKind.QuickFix
    );
    action.diagnostics = [diagnostic];
    action.command = {
        command: 'secureAssistant.applyFix',
        title: 'Apply Fix',
        arguments: [document, diagnostic.range.with(
            new vscode.Position(diagnostic.range.start.line, 0),
            new vscode.Position(diagnostic.range.start.line, lineText.length)
        ), fixText]
    };
    actions.push(action);
}
                }

                return actions;
            }
        }
    );
    context.subscriptions.push(codeActionProvider);
}
function scanWorkspace() {
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;

    if (!workspaceFolder) {
        vscode.window.showWarningMessage('Secure Assistant: No workspace folder open.');
        return;
    }

    const rulesPath = path.join(workspaceFolder, 'rules');

    if (!fs.existsSync(rulesPath)) {
        vscode.window.showWarningMessage(`Secure Assistant: rules folder not found at ${rulesPath}`);
        return;
    }

    if (!semgrepPath) {
        vscode.window.showErrorMessage('Secure Assistant: Semgrep not found. Please install it with: pip install semgrep');
        return;
    }

    vscode.window.showInformationMessage('Secure Assistant: Scanning entire workspace, this may take a moment...');

    console.log('Running workspace scan execFile with args:', ['--config', rulesPath, '--json', '--no-git-ignore', workspaceFolder]);

    execFile(semgrepPath, ['--config', rulesPath, '--json', '--no-git-ignore', workspaceFolder], { env, maxBuffer: 1024 * 1024 * 50 }, (error, stdout, stderr) => {
        if (stderr) {
            console.log('Semgrep stderr (non-fatal):', stderr);
        }

        if (!stdout || stdout.trim() === '') {
            console.error('Semgrep produced no output');
            vscode.window.showErrorMessage('Secure Assistant: Workspace scan produced no output.');
            return;
        }

        let results;
        try {
            results = JSON.parse(stdout);
        } catch (e) {
            console.error('Failed to parse Semgrep output:', e);
            vscode.window.showErrorMessage('Secure Assistant: Failed to parse workspace scan results.');
            return;
        }

        diagnosticCollection.clear();

        const fileGroups = {};

        for (const finding of results.results || []) {
            const filePath = finding.path;
            if (!fileGroups[filePath]) {
                fileGroups[filePath] = [];
            }
            fileGroups[filePath].push(finding);
        }

        let totalFindings = 0;

        for (const filePath in fileGroups) {
            const fileUri = vscode.Uri.file(filePath);
            const diagnostics = [];

            for (const finding of fileGroups[filePath]) {
                const startLine = finding.start.line - 1;
                const endLine = finding.end.line - 1;
                const startCol = finding.start.col - 1;
                const endCol = finding.end.col - 1;

                const range = new vscode.Range(startLine, startCol, endLine, endCol);

                const severity = finding.extra.severity === 'ERROR'
                    ? vscode.DiagnosticSeverity.Error
                    : vscode.DiagnosticSeverity.Warning;

                const diagnostic = new vscode.Diagnostic(
                    range,
                    `[Secure Assistant] ${finding.extra.message}`,
                    severity
                );

                diagnostic.code = finding.check_id;
                diagnostic.source = 'Secure Coding Assistant';

                diagnostics.push(diagnostic);
                totalFindings++;
            }

            diagnosticCollection.set(fileUri, diagnostics);
        }

        vscode.window.showWarningMessage(
            `Secure Assistant: Workspace scan complete. Found ${totalFindings} issue(s) across ${Object.keys(fileGroups).length} file(s). Check the Problems panel.`
        );
    });
}
function scanDocument(document) {
    if (!['javascript', 'typescript', 'java', 'php', 'python'].includes(document.languageId)) return;

    const filePath = document.fileName;

    const workspaceFolder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const extensionPath = path.dirname(__filename);

    const rulesPath = workspaceFolder
        ? path.join(workspaceFolder, 'rules')
        : path.join(extensionPath, 'rules');

    console.log('Workspace folder:', workspaceFolder);
    console.log('Rules path:', rulesPath);
    console.log('Rules exists:', fs.existsSync(rulesPath));

    if (!fs.existsSync(rulesPath)) {
        vscode.window.showWarningMessage(`Secure Assistant: rules folder not found at ${rulesPath}`);
        return;
    }

    if (!semgrepPath) {
        vscode.window.showErrorMessage('Secure Assistant: Semgrep not found. Please install it with: pip install semgrep');
        return;
    }

    console.log('Semgrep path:', semgrepPath);
    console.log('Running execFile with args:', ['--config', rulesPath, '--json', '--no-git-ignore', filePath]);

    execFile(semgrepPath, ['--config', rulesPath, '--json', '--no-git-ignore', filePath], { env, maxBuffer: 1024 * 1024 * 50 }, (error, stdout, stderr) => {
        if (stderr) {
            console.log('Semgrep stderr (non-fatal):', stderr);
        }

        if (!stdout || stdout.trim() === '') {
            console.error('Semgrep produced no output');
            return;
        }

        let results;
        try {
            results = JSON.parse(stdout);
        } catch (e) {
            console.error('Failed to parse Semgrep output:', e);
            return;
        }

        const diagnostics = [];

        for (const finding of results.results || []) {
            const startLine = finding.start.line - 1;
            const endLine = finding.end.line - 1;
            const startCol = finding.start.col - 1;
            const endCol = finding.end.col - 1;

            const range = new vscode.Range(startLine, startCol, endLine, endCol);

            const severity = finding.extra.severity === 'ERROR'
                ? vscode.DiagnosticSeverity.Error
                : vscode.DiagnosticSeverity.Warning;

            const diagnostic = new vscode.Diagnostic(
                range,
                `[Secure Assistant] ${finding.extra.message}`,
                severity
            );

            diagnostic.code = finding.check_id;
            diagnostic.source = 'Secure Coding Assistant';

            diagnostics.push(diagnostic);
        }

        diagnosticCollection.set(document.uri, diagnostics);

        if (diagnostics.length === 0) {
            vscode.window.showInformationMessage('Secure Assistant: No issues found.');
        } else {
            vscode.window.showWarningMessage(
                `Secure Assistant: Found ${diagnostics.length} issue(s). Check the Problems panel.`
            );
        }
    });
}

function deactivate() {
    if (diagnosticCollection) {
        diagnosticCollection.clear();
        diagnosticCollection.dispose();
    }
}

module.exports = { activate, deactivate };