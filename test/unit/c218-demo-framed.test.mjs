// c218: /demo inside another site's frame shows its own address to copy, because downloads can be refused there.
// The line is added to the demo page only; the assistants' card and the saved report do not have it.
import { serveDemo, demoPage } from "../../src/demo.js";
import { appHtml, reportPage } from "../../src/tool.js";
import { ok, eq, sample } from "./check.mjs";

const { env, res } = await sample();
const title = "Climate risk screening demo: 12 sample assets";
const plain = reportPage(res.full, "https://x", { title });
const demo = demoPage(res.full, "https://x");

// The demo is the report page plus one block, just before the only </body>.
const start = demo.lastIndexOf("<script>", demo.indexOf("demo-own-tab"));
const end = demo.indexOf("</body>");
const block = demo.slice(start, end);
eq(demo.slice(0, start) + demo.slice(end), plain, "the demo without its block is the report page");
eq(demo.split("</body>").length, 2, "one </body> in the demo");
eq(block.split("<script>").length, 2, "the block is one script element");
ok(block.endsWith("</script>\n"), "the block ends just before </body>");
eq(demo.split(block).length, 2, "the block appears once");

// Nothing leaks into the card or the saved report.
ok(!appHtml("https://x").includes("demo-own-tab"), "no line in the assistants' card");
ok(!plain.includes("demo-own-tab"), "no line in the saved report");

// The words. The line is the script's string literal, which is also valid JSON.
const lineOf = (script) => JSON.parse(script.match(/var line = (".*");\n/)[1]);
const line = lineOf(block);
eq(line.replace(/<[^>]*>/g, ""), "If a download does not start here, copy this address into a new browser tab and download from there: https://x/demo", "the line's words");
ok(!/<a[\s>]|href|data-href|—/.test(line), "the line is not a link and has no em dash");
ok(/<p class="status" id="demo-own-tab">/.test(line), "the line uses the card's status style");
ok(/<span style="[^"]*user-select: all[^"]*overflow-wrap: anywhere[^"]*color: var\(--text\)">https:\/\/x\/demo<\/span>/.test(line), "the address selects in one click and wraps");
ok(!/var line = "[^\n]*</.test(block), "no raw < in the script's string");
const odd = demoPage(res.full, 'https://x"<&>');
const oddLine = lineOf(odd.slice(odd.lastIndexOf("<script>", odd.indexOf("demo-own-tab")), odd.indexOf("</body>")));
ok(oddLine.includes(">https://x&quot;&lt;&amp;&gt;/demo</span>"), "the origin is escaped");

// The script, run on small stand-ins. #app's children are boxes; a box may hold one button.
const code = block.slice("<script>".length, block.lastIndexOf("</script>"));
const exportsBox = { cls: "actions", action: "export" }, linksBox = { cls: "actions" };
const templateBox = { cls: "hint", action: "template" }, loading = { cls: "hint" };
const run = (boxes, { framed = true } = {}) => {
  let kids = [];
  const observers = [];
  const box = (b) => {
    const kid = { ...b };
    kid.insertAdjacentHTML = (where, html) => { if (where === "afterend") kids.splice(kids.indexOf(kid) + 1, 0, { html }); };
    return kid;
  };
  const app = {
    querySelector: (selector) => {
      const kid = kids.find((k) => k.action && selector.includes(`[data-action="${k.action}"]`));
      return kid ? { closest: (s) => (s.split(", ").includes(`.${kid.cls}`) ? kid : null) } : null;
    },
  };
  const document = {
    getElementById: (id) => (id === "app" ? app : kids.find((k) => k.html?.includes(`id="${id}"`)) || null),
  };
  const window = {};
  window.self = window;
  window.top = framed ? {} : window;
  class MutationObserver {
    constructor(fn) { this.fn = fn; }
    observe(target, options) { observers.push({ fn: this.fn, target, options }); }
  }
  const render = (next) => { kids = next.map(box); observers.forEach((o) => o.fn()); };
  kids = boxes.map(box);
  new Function("window", "document", "MutationObserver", code)(window, document, MutationObserver);
  const shape = () => kids.map((k) => (k.html ? "line" : k.action || k.cls));
  return { render, shape, observers, app, again: () => observers.forEach((o) => o.fn()) };
};

const alone = run([exportsBox, linksBox], { framed: false });
eq(alone.shape(), ["export", "actions"], "in its own tab no line is added");
eq(alone.observers.length, 0, "in its own tab nothing is watched");

const framed = run([exportsBox, linksBox]);
eq(framed.shape(), ["export", "line", "actions"], "framed: the line goes straight after the download buttons");
eq(framed.observers.map((o) => [o.target === framed.app, o.options]), [[true, { childList: true }]], "#app's own children are watched");
framed.again();
eq(framed.shape(), ["export", "line", "actions"], "run again: still one line");
framed.render([exportsBox, linksBox]);
eq(framed.shape(), ["export", "line", "actions"], "after #app is rewritten the line is put back, once");
framed.render([templateBox, loading]);
eq(framed.shape(), ["template", "line", "hint"], "upload screen: after the template button's hint");

const early = run([loading]);
eq(early.shape(), ["hint"], "loading screen: nothing is added");
early.render([exportsBox]);
eq(early.shape(), ["export", "line"], "the line comes with the first result");

// The route serves this page.
const served = await (await serveDemo(new Request("https://x/demo"), env, "https://x")).text();
ok(served.includes(block), "/demo serves the block");
