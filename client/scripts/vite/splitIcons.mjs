import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * react-icons ships each icon set as one module, and a module can only live in
 * one chunk, so every icon used anywhere in the app landed in the first
 * bundle. This plugin turns `import { A, B } from 'react-icons/hi'` into one
 * tiny module per icon, which lets each page carry only its own icons.
 * Build only: the dev server keeps the original imports.
 */
const PREFIX = 'virtual:icon/';
const RESOLVED = '\0virtual:icon/';
const IMPORT = /import\s*\{([^}]*)\}\s*from\s*(['"])react-icons\/([a-z0-9]+)\2/g;

export const isIconModule = (id) => id.startsWith(RESOLVED);

export const rewriteIconImports = (code) => code.replace(IMPORT, (_, names, _quote, set) => names
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => {
        const [icon, alias = icon] = name.split(/\s+as\s+/);
        return `import { ${icon} as ${alias} } from '${PREFIX}${set}/${icon}'`;
    })
    .join(';'));

export const readIcons = (source) => new Map(
    source.split(/^export function /m).slice(1).map((part) => {
        const name = part.slice(0, part.search(/\W/));
        return [name, `export function ${part.trim()}`];
    })
);

export const splitIcons = ({ root }) => {
    const sets = new Map();
    const loadSet = (set) => {
        if (!sets.has(set)) {
            const file = path.join(root, 'node_modules/react-icons', set, 'index.mjs');
            sets.set(set, fs.readFile(file, 'utf8').then(readIcons));
        }
        return sets.get(set);
    };

    return {
        name: 'split-icons',
        apply: 'build',
        enforce: 'pre',
        transform(code, id) {
            if (isIconModule(id) || id.includes('node_modules') || !code.includes('react-icons/')) return null;
            return { code: rewriteIconImports(code), map: null };
        },
        resolveId(id) {
            return id.startsWith(PREFIX) ? `\0${id}` : null;
        },
        async load(id) {
            if (!isIconModule(id)) return null;
            const [set, icon] = id.slice(RESOLVED.length).split('/');
            const source = (await loadSet(set)).get(icon);
            if (!source) this.error(`react-icons/${set} has no icon named ${icon}`);
            return { code: `import { GenIcon } from 'react-icons/lib';\n${source}`, moduleSideEffects: false };
        }
    };
};
