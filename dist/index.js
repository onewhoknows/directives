// src/index.ts
var directiveRegistry = {};
function registerDirectives(registry) {
  directiveRegistry = { ...directiveRegistry, ...registry };
}
function runDirectivesOnPageLoad(registry) {
  if (registry) registerDirectives(registry);
  const run = () => processElements(
    document.querySelectorAll("[data-directive], [data-directives]")
  );
  if (document.readyState === "loading") {
    return new Promise((resolve) => {
      document.addEventListener(
        "DOMContentLoaded",
        () => {
          void run().then(resolve);
        },
        { once: true }
      );
    });
  }
  return run();
}
function runDirectivesOnDemand(root = document, registry) {
  if (registry) registerDirectives(registry);
  return processElements(
    root.querySelectorAll("[data-directive], [data-directives]")
  );
}
async function processElements(elements) {
  const arr = Array.from(elements);
  const resolved = await Promise.all(
    arr.map(async (el) => {
      const directives = parseDirectives(el);
      if (directives.length === 0) return null;
      const loaders = [];
      for (const item of directives) {
        const loader = directiveRegistry[item.name];
        if (!loader) {
          console.warn(`Directive "${item.name}" not found for element`, el);
          continue;
        }
        const mod = await loader();
        loaders.push({ fn: mod.default, props: item.props ?? [] });
      }
      return { el, directives: loaders };
    })
  );
  for (const r of resolved) {
    if (!r) continue;
    for (const { fn, props } of r.directives) {
      if (typeof fn === "function") fn(r.el, ...props);
    }
  }
}
function parseDirectives(el) {
  const result = [];
  for (const attr of ["data-directive", "data-directives"]) {
    const raw = el.getAttribute(attr);
    if (!raw) continue;
    const parsed = parseDirectivesAttr(raw);
    if (parsed) result.push(...parsed);
    else console.warn(`Invalid ${attr}: ${raw}`, el);
  }
  return result;
}
function parseDirectivesAttr(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    try {
      parsed = JSON.parse(`[${raw}]`);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(parsed)) parsed = [parsed];
  return parsed.filter(
    (item) => !!item && typeof item === "object" && typeof item.name === "string"
  );
}
export {
  registerDirectives,
  runDirectivesOnDemand,
  runDirectivesOnPageLoad
};
