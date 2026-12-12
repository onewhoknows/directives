// src/index.ts
var directiveRegistry = {};
function registerDirectives(registry) {
  directiveRegistry = { ...directiveRegistry, ...registry };
}
function runDirectivesOnPageLoad(registry) {
  if (registry) registerDirectives(registry);
  const run = () => processElements(document.querySelectorAll("[data-directive]"));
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
  return processElements(root.querySelectorAll("[data-directive]"));
}
async function processElements(elements) {
  const arr = Array.from(elements);
  const resolved = await Promise.all(
    arr.map(async (el) => {
      const raw = el.getAttribute("data-directive");
      if (!raw) return null;
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        console.warn(`Invalid JSON in data-directive: ${raw}`, el);
        return null;
      }
      const loader = directiveRegistry[parsed.name];
      if (!loader) {
        console.warn(`Directive "${parsed.name}" not found for element`, el);
        return null;
      }
      const mod = await loader();
      return { el, fn: mod.default, args: parsed.args ?? [] };
    })
  );
  for (const r of resolved) {
    if (r && typeof r.fn === "function") r.fn(r.el, ...r.args);
  }
}
export {
  registerDirectives,
  runDirectivesOnDemand,
  runDirectivesOnPageLoad
};
