// 言語本体の make generate-api で作成したものを LSP と共有する。
interface Entry {
    aliases: string[];
    min: number;
    max: number;
    args?: string;
}
interface PackageAPI {
    version: string;
    description: string;
    names: string[];
    functions: Record<string, Entry>;
}
export const catalog: {
    builtins: Record<string, Entry>;
    packages: Record<string, PackageAPI>;
} = require('../tools/api.json');

export function signature(name: string, entry?: Entry): string {
    if (!entry) return name + '(...)';
    if (entry.args !== undefined) return name + '(' + entry.args + ')';
    const args = Array.from({ length: Math.max(entry.min, entry.max) }, (_, i) =>
        'arg' + (i + 1) + (i >= entry.min ? '?' : ''));
    if (entry.max < 0) args.push('...');
    return name + '(' + args.join(', ') + ')';
}
