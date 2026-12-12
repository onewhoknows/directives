// src/plugin.ts
import path2 from "node:path";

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
function collectDirectives(cfg, cwd = process.cwd()) {
  const byName = /* @__PURE__ */ new Map();
  for (const dir of cfg.include) {
    const abs = path.resolve(cwd, dir);
    if (!fs.existsSync(abs)) continue;
    for (const d of findDirectives(abs, cfg.exclude)) {
      const prev = byName.get(d.name);
      if (prev) {
        console.warn(`[directives] duplicate "${d.name}": ${prev.filePath} vs ${d.filePath}`);
      }
      byName.set(d.name, d);
    }
  }
  return [...byName.values()];
}
function generateIndexJS(ds, cfg, outDirAbs) {
  let code = `// Auto-generated \u2013 do not edit

`;
  for (const { name } of ds) {
    code += `export function ${name}(...args) {
`;
    code += `  return JSON.stringify({ name: ${JSON.stringify(name)}, args })
`;
    code += `}

`;
  }
  code += `export const directives = {
`;
  for (const { name, filePath } of ds) {
    let rel = path.relative(outDirAbs, filePath).replace(/\\/g, "/");
    if (!rel.startsWith(".")) rel = "./" + rel;
    code += `  ${JSON.stringify(name)}: () => import(${JSON.stringify(rel)}),
`;
  }
  for (const [pkg, names] of Object.entries(cfg.external)) {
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
function generateIndexDTS(ds, outDirAbs) {
  let decl = `// Auto-generated \u2013 do not edit

`;
  decl += `type DirectiveFn = (element: Element, ...args: any[]) => void
`;
  decl += `type DirectiveLoader = () => Promise<{ default: DirectiveFn }>
`;
  decl += `type DirectiveArgs<T> = Parameters<T> extends [any, ...infer Rest] ? Rest : never

`;
  for (const { name, filePath } of ds) {
    let rel = path.relative(outDirAbs, filePath).replace(/\\/g, "/").replace(/\.ts$/, "");
    if (!rel.startsWith(".")) rel = "./" + rel;
    decl += `import type { default as ${name}Directive } from '${rel}'
`;
  }
  decl += `
`;
  for (const { name } of ds) {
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
function writeGeneratedFiles(ds, cfg, cwd = process.cwd()) {
  const outDirAbs = path.resolve(cwd, cfg.outDir);
  fs.mkdirSync(outDirAbs, { recursive: true });
  fs.writeFileSync(path.join(outDirAbs, "index.js"), generateIndexJS(ds, cfg, outDirAbs), "utf-8");
  fs.writeFileSync(path.join(outDirAbs, "index.d.ts"), generateIndexDTS(ds, outDirAbs), "utf-8");
}
function generate(cfg, cwd = process.cwd()) {
  const ds = collectDirectives(cfg, cwd);
  writeGeneratedFiles(ds, cfg, cwd);
  return ds;
}

// src/plugin.ts
var PKG = "@onewhoknows/directives";
var isDirectiveFile = (file) => /\.directive\.ts$/.test(file);
function directivesPlugin(partial = {}) {
  const cfg = resolveConfig(partial);
  let root = process.cwd();
  const run = () => generate(cfg, root);
  const shouldHandle = (file) => {
    if (!isDirectiveFile(file)) return false;
    const normalized = file.replace(/\\/g, "/");
    if (normalized.includes("/node_modules/")) return false;
    if (normalized.split("/").some((s) => cfg.exclude.includes(s))) return false;
    return cfg.include.some((dir) => {
      const dirAbs = path2.resolve(root, dir).replace(/\\/g, "/");
      return normalized.startsWith(dirAbs + "/");
    });
  };
  const invalidateGenerated = (server) => {
    const outAbs = path2.resolve(root, cfg.outDir);
    for (const name of ["index.js", "index.d.ts"]) {
      const mod = server.moduleGraph.getModuleById(path2.join(outAbs, name));
      if (mod) server.moduleGraph.invalidateModule(mod);
    }
  };
  return {
    name: "directives-gen",
    enforce: "pre",
    // TODO: removable once src/index.ts is compiled to dist/index.js
    // (no more import.meta.glob → no need to opt out of pre-bundling).
    config() {
      return {
        optimizeDeps: { exclude: [PKG] },
        ssr: { noExternal: [PKG] }
      };
    },
    configResolved(config) {
      root = config.root;
      run();
    },
    buildStart() {
      run();
    },
    configureServer(server) {
      const handler = (file) => {
        if (!shouldHandle(file)) return;
        run();
        invalidateGenerated(server);
      };
      server.watcher.on("add", handler);
      server.watcher.on("unlink", handler);
    },
    handleHotUpdate({ file, server }) {
      if (!shouldHandle(file)) return;
      run();
      invalidateGenerated(server);
    }
  };
}
export {
  directivesPlugin as default
};
