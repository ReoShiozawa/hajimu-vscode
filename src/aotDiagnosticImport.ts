import * as vscode from 'vscode';
import { lstat, open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { maxReportBytes, parseAotDiagnostics } from './aotDiagnosticParser';

// Only the file explicitly selected by the user is read. Never execute a report.
export function registerAotDiagnosticImport(context: vscode.ExtensionContext) {
    const collection = vscode.languages.createDiagnosticCollection('hajimu-aot');
    context.subscriptions.push(collection,
        vscode.workspace.onDidChangeTextDocument(e => collection.delete(e.document.uri)),
        vscode.workspace.onDidCloseTextDocument(d => collection.delete(d.uri)),
        vscode.commands.registerCommand('hajimu.importAotDiagnostics', async () => {
            const editor = vscode.window.activeTextEditor;
            if (!editor || editor.document.languageId !== 'hajimu') {
                void vscode.window.showWarningMessage('先に、診断対象のはじむ原稿を開いてください。');
                return;
            }
            const doc = editor.document;
            const version = doc.version;
            const chosen = await vscode.window.showOpenDialog({
                canSelectMany: false, canSelectFolders: false,
                filters: { 'コード生成診断票': ['json'] }
            });
            if (!chosen || chosen.length !== 1 || chosen[0].scheme !== 'file') return;
            try {
                const status = await lstat(chosen[0].fsPath);
                if (!status.isFile() || status.size > maxReportBytes) throw new Error('通常ファイルを選択してください。');
                const flags = constants.O_RDONLY | (process.platform === 'win32' ? 0 : constants.O_NOFOLLOW | constants.O_NONBLOCK);
                const handle = await open(chosen[0].fsPath, flags);
                try {
                    const info = await handle.stat();
                    if (!info.isFile() || info.size > maxReportBytes) throw new Error('診断票が通常ファイルでないか大きすぎます。');
                    const buffer = Buffer.alloc(maxReportBytes + 1);
                    let length = 0;
                    while (length < buffer.length) {
                        const count = await handle.read(buffer, length, buffer.length - length, length);
                        if (!count.bytesRead) break;
                        length += count.bytesRead;
                    }
                    if (length > maxReportBytes) throw new Error('診断票が上限を超えています。');
                    const bytes = buffer.subarray(0, length);
                    const text = bytes.toString('utf8');
                    if (!Buffer.from(text, 'utf8').equals(bytes)) throw new Error('診断票がUTF-8ではありません。');
                    if (doc.isClosed || doc.version !== version) throw new Error('原稿が変更されました。再度診断票を選んでください。');
                    const parsed = parseAotDiagnostics(text, doc.getText());
                    const diagnostics = parsed.flatMap(d => {
                        if (d.line === null) return [];
                        const x = new vscode.Diagnostic(new vscode.Range(d.line, d.start, d.line, d.end),
                            d.message, vscode.DiagnosticSeverity.Error);
                        x.code = d.code;
                        x.source = 'はじむ AOT';
                        return [x];
                    });
                    collection.set(doc.uri, diagnostics);
                    const unlocated = parsed.length - diagnostics.length;
                    if (unlocated) {
                        const codes = [...new Set(parsed.filter(d => d.line === null).map(d => d.code))].join(", ");
                        void vscode.window.showWarningMessage(`位置を特定できない診断 ${unlocated} 件 (${codes})。原稿に架空の位置は付けません。`);
                    } else {
                        void vscode.window.showInformationMessage(`コード生成診断 ${diagnostics.length} 件を表示しました。`);
                    }
                } finally { await handle.close(); }
            } catch {
                collection.delete(doc.uri);
                void vscode.window.showWarningMessage('診断票の形式・原稿のハッシュ・位置・容量を確認してください。');
            }
        })
    );
}
