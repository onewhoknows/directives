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
  const emitters = ds.map(({ name }) => `export function ${name}(...props) {
  return JSON.stringify({ name: ${JSON.stringify(name)}, props })
}`).join("\n\n");
  const loaders = [
    ...ds.map(({ name, filePath }) => {
      let rel = path.relative(outDirAbs, filePath).replace(/\\/g, "/");
      if (!rel.startsWith(".")) rel = "./" + rel;
      return `  ${JSON.stringify(name)}: () => import(${JSON.stringify(rel)}),`;
    }),
    ...Object.entries(cfg.external).flatMap(
      ([pkg, names]) => names.map((name) => `  ${JSON.stringify(name)}: () =>
    import(${JSON.stringify(pkg)}).then((m) => {
      if (typeof m[${JSON.stringify(name)}] !== 'function') {
        throw new Error(
          '[@onewhoknows/directives] Directive "' + ${JSON.stringify(name)} +
          '" not found in package "' + ${JSON.stringify(pkg)} + '". ' +
          'Check the "external" field in directives.config.ts.'
        )
      }
      return { default: m[${JSON.stringify(name)}] }
    }),`)
    )
  ].join("\n");
  return `// Auto-generated - do not edit

${emitters}

export const directives = {
${loaders}
}
`;
}
function generateIndexDTS(ds, outDirAbs) {
  const imports = ds.map(({ name, filePath }) => {
    let rel = path.relative(outDirAbs, filePath).replace(/\\/g, "/").replace(/\.ts$/, "");
    if (!rel.startsWith(".")) rel = "./" + rel;
    return `import type { default as ${name}Directive } from '${rel}'`;
  }).join("\n");
  const emitters = ds.map(
    ({ name }) => `/** @see {@link ${name}Directive} */
export declare function ${name}(...props: DirectiveArgs<typeof ${name}Directive>): string`
  ).join("\n\n");
  return `// Auto-generated - do not edit

type DirectiveFn = (element: Element, ...props: any[]) => void
type DirectiveLoader = () => Promise<{ default: DirectiveFn }>
type DirectiveArgs<T extends (...args: any[]) => any> = Parameters<T> extends [any, ...infer Rest] ? Rest : never

${imports}

${emitters}

export declare const directives: Record<string, DirectiveLoader>
`;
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
