#!/usr/bin/env node

// src/cli.ts
import fs2 from "node:fs";
import path2 from "node:path";
import { pathToFileURL } from "node:url";

// src/pluginScript.ts
import fs from "node:fs";
import path from "node:path";
var defaultConfig = {
  include: ["src"],
  exclude: [],
  outDir: ".directives",
  external: {}
};
function resolveConfig(partial = {}) {
  return {
    include: partial.include ?? defaultConfig.include,
    exclude: [.../* @__PURE__ */ new Set([...defaultConfig.exclude, ...partial.exclude ?? []])],
    outDir: partial.outDir ?? defaultConfig.outDir,
    external: { ...defaultConfig.external, ...partial.external ?? {} }
  };
}
function findDirectives(srcDir, exclude) {
  let entries;
  try {
    entries = fs.readdirSync(srcDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const results = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const fullPath = path.join(srcDir, entry.name);
    if (entry.isDirectory()) {
      if (exclude.includes(entry.name)) continue;
      results.push(...findDirectives(fullPath, exclude));
    } else if (/\.directive\.ts$/.test(entry.name)) {
      results.push({
        name: entry.name.replace(/\.directive\.ts$/, ""),
        filePath: fullPath
      });
    }
  }
  return results;
}
function collectDirectives(cfg2, cwd = process.cwd()) {
  const byName = /* @__PURE__ */ new Map();
  for (const dir of cfg2.include) {
    const abs = path.resolve(cwd, dir);
    if (!fs.existsSync(abs)) continue;
    for (const d of findDirectives(abs, cfg2.exclude)) {
      const prev = byName.get(d.name);
      if (prev) {
        console.warn(`[directives] duplicate "${d.name}": ${prev.filePath} vs ${d.filePath}`);
      }
      byName.set(d.name, d);
    }
  }
  return [...byName.values()];
}
function generateIndexJS(ds2, cfg2, outDirAbs) {
  let code = `// Auto-generated \u2013 do not edit

`;
  for (const { name } of ds2) {
    code += `export function ${name}(...args) {
`;
    code += `  return JSON.stringify({ name: ${JSON.stringify(name)}, args })
`;
    code += `}

`;
  }
  code += `export const directives = {
`;
  for (const { name, filePath } of ds2) {
    let rel = path.relative(outDirAbs, filePath).replace(/\\/g, "/");
    if (!rel.startsWith(".")) rel = "./" + rel;
    code += `  ${JSON.stringify(name)}: () => import(${JSON.stringify(rel)}),
`;
  }
  for (const [pkg, names] of Object.entries(cfg2.external)) {
    for (const name of names) {
      code += `  ${JSON.stringify(name)}: () =>
`;
      code += `    import(${JSON.stringify(pkg)}).then((m) => {
`;
      code += `      if (typeof m[${JSON.stringify(name)}] !== 'function') {
`;
      code += `        throw new Error(
`;
      code += `          '[@onewhoknows/directives] Directive "' + ${JSON.stringify(name)} +
`;
      code += `          '" not found in package "' + ${JSON.stringify(pkg)} + '". ' +
`;
      code += `          'Check the "external" field in directives.config.ts.'
`;
      code += `        )
`;
      code += `      }
`;
      code += `      return { default: m[${JSON.stringify(name)}] }
`;
      code += `    }),
`;
    }
  }
  code += `}
`;
  return code;
}
function generateIndexDTS(ds2, outDirAbs) {
  let decl = `// Auto-generated \u2013 do not edit

`;
  decl += `type DirectiveFn = (element: Element, ...args: any[]) => void
`;
  decl += `type DirectiveLoader = () => Promise<{ default: DirectiveFn }>
`;
  decl += `type DirectiveArgs<T> = Parameters<T> extends [any, ...infer Rest] ? Rest : never

`;
  for (const { name, filePath } of ds2) {
    let rel = path.relative(outDirAbs, filePath).replace(/\\/g, "/").replace(/\.ts$/, "");
    if (!rel.startsWith(".")) rel = "./" + rel;
    decl += `import type { default as ${name}Directive } from '${rel}'
`;
  }
  decl += `
`;
  for (const { name } of ds2) {
    decl += `/** @see {@link ${name}Directive} */
`;
    decl += `export declare function ${name}(...args: DirectiveArgs<typeof ${name}Directive>): string
`;
  }
  decl += `
export declare const directives: Record<string, DirectiveLoader>
`;
  return decl;
}
function writeGeneratedFiles(ds2, cfg2, cwd = process.cwd()) {
  const outDirAbs = path.resolve(cwd, cfg2.outDir);
  fs.mkdirSync(outDirAbs, { recursive: true });
  fs.writeFileSync(path.join(outDirAbs, "index.js"), generateIndexJS(ds2, cfg2, outDirAbs), "utf-8");
  fs.writeFileSync(path.join(outDirAbs, "index.d.ts"), generateIndexDTS(ds2, outDirAbs), "utf-8");
}
function generate(cfg2, cwd = process.cwd()) {
  const ds2 = collectDirectives(cfg2, cwd);
  writeGeneratedFiles(ds2, cfg2, cwd);
  return ds2;
}

// src/cli.ts
var CONFIG_FILES = [
  "directives.config.ts",
  "directives.config.mts",
  "directives.config.js",
  "directives.config.mjs"
];
async function loadConfig() {
  for (const name of CONFIG_FILES) {
    const p = path2.resolve(process.cwd(), name);
    if (!fs2.existsSync(p)) continue;
    try {
      const mod = await import(pathToFileURL(p).href);
      return mod.default ?? mod;
    } catch (err) {
      const code = err.code;
      if (name.endsWith(".ts") && code === "ERR_UNKNOWN_FILE_EXTENSION") {
        throw new Error(
          `[@onewhoknows/directives] Cannot load ${name}: this Node (${process.version}) has no native TypeScript support.
Upgrade to Node \u226522.18 / \u226523.6, or use directives.config.js.`
        );
      }
      throw err;
    }
  }
  return {};
}
var cfg = resolveConfig(await loadConfig());
var ds = generate(cfg);
var externalCount = Object.values(cfg.external).reduce((n, arr) => n + arr.length, 0);
console.log(
  `\u2705 @onewhoknows/directives \u2014 ${ds.length} local` + (externalCount ? `, ${externalCount} external` : "") + ` \u2192 ${cfg.outDir}`
);
