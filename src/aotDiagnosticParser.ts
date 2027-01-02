// Compiler report positions are mapped only against the same UTF-8 source.
import { createHash } from 'node:crypto';

export const maxReportBytes = 64 * 1024;
const maxSourceBytes = 4 * 1024 * 1024;
const messages = {
    AOT_TYPE: 'この型は選択したコード生成プロファイルでは使えません。',
    AOT_RANGE: '値または演算結果が許容範囲を超えました。',
    AOT_UNSUPPORTED: 'この構文または操作は選択した生成経路では未対応です。',
    AOT_BUDGET: '処理量またはメモリの予算を超えました。',
    AOT_ERROR: 'コード生成に失敗しました。生成側の検証結果を確認してください。'
} as const;
type DiagnosticCode = keyof typeof messages;
type Encoding = 'utf8-byte' | 'utf16' | 'codepoint';

export type ImportedDiagnostic = ({ line: number; start: number; end: number } |
    { line: null; start: null; end: null }) & { code: DiagnosticCode; message: string };

function exactKeys(value: unknown, keys: string[]): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value) &&
        Object.keys(value).length === keys.length &&
        keys.every(k => Object.prototype.hasOwnProperty.call(value, k));
}

function index(value: unknown): number {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)
        throw new Error('位置は1始まりの整数で指定してください。');
    return value - 1;
}

// Return a VS Code UTF-16 offset, rejecting a byte/word in the middle of a scalar.
function columnOffset(line: string, column: number, encoding: Encoding): number {
    let requested = 0;
    let offset = 0;
    for (const scalar of line) {
        if (offset === column && encoding === 'utf16') return offset;
        if (requested === column && encoding !== 'utf16') return offset;
        offset += scalar.length;
        requested += encoding === 'utf8-byte' ? Buffer.byteLength(scalar, 'utf8') : 1;
    }
    if ((encoding === 'utf16' ? offset : requested) === column) return offset;
    throw new Error('文字境界または行の範囲外です。');
}

export function parseAotDiagnostics(report: string, source: string): ImportedDiagnostic[] {
    if (Buffer.byteLength(report, 'utf8') > maxReportBytes || Buffer.byteLength(source, 'utf8') > maxSourceBytes)
        throw new Error('診断票または原稿が上限を超えています。');
    // A JavaScript unpaired surrogate would otherwise be replaced by UTF-8 encoding.
    if (Buffer.from(source, 'utf8').toString('utf8') !== source)
        throw new Error('原稿のUnicodeが不正です。');
    const data: unknown = JSON.parse(report);
    if (!exactKeys(data, ['schema','source_sha256','column_encoding','diagnostics']) ||
        data.schema !== 'hajimu.aot.diagnostics.v1' ||
        typeof data.source_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(data.source_sha256))
        throw new Error('未対応の診断票形式です。');
    if (data.source_sha256 !== createHash('sha256').update(source, 'utf8').digest('hex'))
        throw new Error('現在の原稿と診断票が一致しません。再生成してください。');
    const encoding = data.column_encoding;
    if (encoding !== 'utf8-byte' && encoding !== 'utf16' && encoding !== 'codepoint')
        throw new Error('未対応の列番号形式です。');
    if (!Array.isArray(data.diagnostics) || data.diagnostics.length > 256)
        throw new Error('診断は最大256件です。');
    const lines = source.split(/\r\n|\n|\r/);
    return data.diagnostics.map(entry => {
        if (!exactKeys(entry, ['code','line','column','end_column']) ||
            typeof entry.code !== 'string' || !Object.prototype.hasOwnProperty.call(messages, entry.code))
            throw new Error('未対応の診断コードです。');
        const code = entry.code as DiagnosticCode;
        // The compiler may explicitly decline to invent a source position.
        if (entry.line === null && entry.column === null && entry.end_column === null)
            return { line:null, start:null, end:null, code, message:messages[code] };
        const line = index(entry.line);
        if (line >= lines.length) throw new Error('行番号が範囲外です。');
        const start = columnOffset(lines[line], index(entry.column), encoding);
        const end = columnOffset(lines[line], index(entry.end_column), encoding);
        if (end < start) throw new Error('診断範囲が逆転しています。');
        return { line, start, end, code, message: messages[code] };
    });
}
