// c344: one address search at a time in each running copy of the engine, sent at least 1.1 seconds after the last answer,
// and the search's address as a setting. Every search here is a stub and all time is made: no live search, no real wait.
//
// The made-clock checks run on a copy of geocode.js of their own (the "?c344" import). It has its own record of the last
// answer and of the search under way, so no made time is left behind for the address tests that run after this file in
// the same process.
import { ok, eq } from "./check.mjs";
import { SITE, RUNTIME, LIMITS, configure } from "../../src/config.js";
import { getJson, sleep } from "../../src/http.js";
import { NOMINATIM } from "../../src/geocode.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { nodeEnv } from "../../src/node-env.mjs";
import worker from "../../src/index.js";
import { fakeEnv } from "../env.mjs";

const G = await import("../../src/geocode.js?c344");
const NOT_FOUND = "Address not found. Check it, or add latitude and longitude.";
const NO_ANSWER = "The address search didn't respond. Try again, or add latitude and longitude.";

// ---------------------------------------------------------------- two made clocks
// Both keep a real time T, the timers set and the answers due. One event is run, all promises settle, then the next.
//   plain  (as Node): Date.now() reads T everywhere.
//   hosted (as the source of Cloudflare's runtime reads): in a timer's callback Date.now() reads the time the timer was
//          due, and after an answer it reads T. A new timer is due at the reading plus the delay, so it can be past.
// Overdue timers run in the order they were due, before answers that arrive at the same T. Times given to a clock and
// read from it are counted from its start. Each clock starts well after the last one ended.
const settle = () => new Promise((res) => setImmediate(res));
let epoch = 1e12;
function madeClock(hosted) {
  const start = (epoch += 1e7);
  let T = start, reading = start, seq = 0;
  const timers = new Map();
  const coming = [];
  return {
    get T() { return T - start; },
    now: () => (hosted ? reading : T),
    setTimeout: (fn, ms = 0) => { const id = ++seq; timers.set(id, { id, due: (hosted ? reading : T) + Math.max(0, ms), fn }); return id; },
    clearTimeout: (id) => { timers.delete(id); },
    at: (t, fn) => { coming.push({ at: start + t, n: ++seq, fn }); },   // something that arrives at a given time
    after: (ms, fn) => { coming.push({ at: T + ms, n: ++seq, fn }); },  // something that arrives `ms` from now
    block: (t) => { T = Math.max(T, start + t); },                      // the copy runs nothing until then
    async run() {
      for (let i = 0; ; i++) {
        await settle();
        if (i > 100000) throw new Error("the made clock did not come to rest");
        const timer = [...timers.values()].sort((a, b) => a.due - b.due || a.id - b.id)[0];
        coming.sort((a, b) => a.at - b.at || a.n - b.n);
        const next = coming[0];
        if (!timer && !next) return;
        if (timer && (timer.due <= T || !next || timer.due <= next.at)) {
          timers.delete(timer.id);
          T = Math.max(T, timer.due);
          reading = hosted ? timer.due : T;
          timer.fn();
        } else {
          coming.shift();
          T = Math.max(T, next.at);
          reading = T;
          next.fn();
        }
      }
    },
  };
}

// Runs `body` on a made clock with the search and the Worker's cache stubbed, and puts back all that it replaced.
// `plan(send)` says how one search ends: { after, status } answers, { after, broken } fails with no status, {} never
// answers (the 8 second limit ends it), { held } leaves it to the test. `cache`: "answers", "rejects" or "missing".
async function made(hosted, { plan = () => ({ after: 400 }), cache = "answers" } = {}, body) {
  const kept = { now: Date.now, set: globalThis.setTimeout, clear: globalThis.clearTimeout, fetch: globalThis.fetch,
    caches: Object.getOwnPropertyDescriptor(globalThis, "caches") };
  const clock = madeClock(hosted);
  const sends = [], looks = [];
  let open = 0;
  Date.now = clock.now;
  globalThis.setTimeout = clock.setTimeout;
  globalThis.clearTimeout = clock.clearTimeout;
  globalThis.fetch = (url, init) => {
    const u = new URL(String(url));
    const send = { at: clock.T, end: null, q: u.searchParams.get("q"), cc: u.searchParams.get("countrycodes") || "",
      url: String(url), headers: init.headers, open: ++open };
    sends.push(send);
    const p = plan(send);
    return new Promise((resolve, reject) => {
      let done = false;
      const end = (settleIt, value) => { if (done) return; done = true; open--; send.end = clock.T; settleIt(value); };
      const answer = () => (p.broken ? end(reject, new TypeError("fetch failed"))
        : end(resolve, { ok: !p.status, status: p.status || 200, json: async () => [] }));
      if (p.held) { p.held(answer); return; }   // its request was dropped: neither its answer nor its 8 second limit comes
      init.signal.addEventListener("abort", () => end(reject, new DOMException("This operation was aborted", "AbortError")));
      if (p.after != null) clock.after(p.after, answer);
    });
  };
  const match = (key) => {
    looks.push({ at: clock.T, key: String(key) });
    if (cache === "rejects") return Promise.reject(new Error("no cache here"));
    return new Promise((res) => clock.after(5, () => res(undefined)));
  };
  Object.defineProperty(globalThis, "caches", { configurable: true, writable: true,
    value: cache === "missing" ? undefined : { default: { match } } });
  try {
    await body(clock, sends, looks);
  } finally {
    Date.now = kept.now;
    globalThis.setTimeout = kept.set;
    globalThis.clearTimeout = kept.clear;
    globalThis.fetch = kept.fetch;
    if (kept.caches) Object.defineProperty(globalThis, "caches", kept.caches);
    else delete globalThis.caches;
  }
}

const rows = (label, n, extra = {}) => Array.from({ length: n }, (_, i) => ({ name: `${label}${i + 1}`, address: `${label} street ${i + 1}`, ...extra }));
// Asks for one screening of `list` at time `t`; the object returned says how it ended.
function screening(clock, t, list) {
  const s = { list, done: false, error: null };
  clock.at(t, () => { G.locateAll(list).then(() => { s.done = true; }, (e) => { s.error = e; }); });
  return s;
}
const times = (sends) => sends.map((s) => s.at);
const closest = (sends) => Math.min(...sends.slice(1).map((s, i) => s.at - sends[i].at));
const BOTH = [["plain", false], ["hosted", true]];

// ---------------------------------------------------------------- A1: worked examples 1 and 2 (plain clock)
await made(false, {}, async (clock, sends) => {
  const all = [[0, "a"], [100, "b"], [300, "c"]].map(([t, q]) => screening(clock, t, rows(q, 1)));
  await clock.run();
  eq(times(sends), [0, 1500, 3000], "c344 A1: three searches asked at 0, 100 and 300 ms, each answered in 400");
  ok(all.every((s) => s.done), "c344 A1: all three end");
});
await made(false, {}, async (clock, sends) => {
  const all = [screening(clock, 0, rows("s", 25)), screening(clock, 0, rows("t", 25))];
  await clock.run();
  eq(times(sends), Array.from({ length: 50 }, (_, i) => i * 1500), "c344 A1: two screenings of 25 addresses, 50 sends 1,500 ms apart");
  ok(all.every((s) => s.done), "c344 A1: both screenings end");
});

// ---------------------------------------------------------------- A3: a copy blocked for 10 seconds while three wait
// An earlier search is answered at 0, so all three wait for 1,100; nothing runs again until 11,100.
async function blocked(clock, until) {
  const all = [screening(clock, 0, rows("warm", 1))];
  for (const q of ["a", "b", "c"]) all.push(screening(clock, 1, rows(q, 1)));
  clock.at(2, () => clock.block(until));
  await clock.run();
  return all;
}
const warmFirst = (send) => ({ after: send.q.startsWith("warm") ? 0 : 400 });
for (const [name, hosted] of BOTH) {
  await made(hosted, { plan: warmFirst }, async (clock, sends) => {
    const all = await blocked(clock, 11100);
    const three = sends.slice(1);
    ok(three.length === 3 && closest(three) >= 1100, `c344 A3 (${name} clock): no two sends less than 1,100 ms apart after a 10 s block: ${JSON.stringify(times(three))}`);
    if (hosted) eq(times(three), [11100, 12205, 13705], "c344 A3: worked example 3 on the hosted clock");
    ok(all.every((s) => s.done), `c344 A3 (${name} clock): all three end`);
  });
}

// ---------------------------------------------------------------- A2: three screenings at once, quick and slow answers
for (const [name, hosted] of BOTH) {
  for (const r of [0, 400, 2500]) {
    await made(hosted, { plan: () => ({ after: r }) }, async (clock, sends) => {
      const all = ["a", "b", "c"].map((q) => screening(clock, 0, rows(q, 4)));
      await clock.run();
      const label = `c344 A2 (${name} clock, answers after ${r} ms)`;
      eq([sends.length, Math.max(...sends.map((s) => s.open))], [12, 1], `${label}: 12 searches, never two under way`);
      ok(sends.slice(1).every((s, i) => s.at - sends[i].end >= 1100), `${label}: each send 1,100 ms or more after the last answer`);
      ok(all.every((s) => s.done), `${label}: all three screenings end`);
    });
  }
}

// ---------------------------------------------------------------- A4: worked example 3, one timer 500 ms late
await made(true, { plan: warmFirst }, async (clock, sends) => {
  await blocked(clock, 1600);
  eq(times(sends.slice(1)), [1600, 3100, 4600], "c344 A4: a timer 500 ms late on the hosted clock, the next send is 1,500 ms after the last");
});

// ---------------------------------------------------------------- A5: the clock can catch the fault
// The loop of the spec's round 0, which took the time of sending. A3 and A4 must catch it on the hosted clock.
for (const [until, want] of [[11100, [11100, 11100, 11100]], [1600, [1600, 2200, 3300]]]) {
  await made(true, {}, async (clock, sends) => {
    let last = 0;
    const search = async (q) => {
      for (;;) {
        const wait = last + 1100 - Date.now();
        if (wait <= 0) break;
        await sleep(wait);
      }
      last = Date.now();
      try { await getJson(`https://nominatim.openstreetmap.org/search?q=${q}`, { timeoutMs: 8000 }); } catch { /* the 8 second limit */ }
    };
    clock.at(0, () => { last = Date.now(); });   // an earlier search, answered at 0
    for (const q of ["a", "b", "c"]) clock.at(1, () => { search(q); });
    clock.at(2, () => clock.block(until));
    await clock.run();
    eq(times(sends), want, `c344 A5: round 0's loop sends less than 1,100 ms apart with the copy blocked until ${until}`);
  });
}

// ---------------------------------------------------------------- A6: every kind of failure gives the turn back
const FAILURES = [["429", { after: 400, status: 429 }, 0], ["500", { after: 400, status: 500 }, 0],
  ["a broken connection", { after: 400, broken: true }, 1], ["the 8 second limit", {}, 1]];
for (const [name, hosted] of BOTH) {
  for (const [kind, how, wantLooks] of FAILURES) {
    await made(hosted, { plan: (s) => (s.q.startsWith("a") ? how : { after: 400 }) }, async (clock, sends, looks) => {
      const a = screening(clock, 0, rows("a", 1)), b = screening(clock, 0, rows("b", 1));
      await clock.run();
      const label = `c344 A6 (${name} clock, ${kind})`;
      ok(a.done && b.done && sends.length === 2, `${label}: both screenings end`);
      const gap = sends[1].at - sends[0].end;
      ok(gap >= 1100 && sends[1].at - sends[0].at < G.NOMINATIM.leaseMs, `${label}: the turn is given back and the gap holds (${gap} ms)`);
      eq([a.list[0].problem, b.list[0].problem], [NO_ANSWER, NOT_FOUND], `${label}: the rows read as before`);
      eq(looks.map((l) => l.key), Array(wantLooks).fill(`${SITE}/address-clock`), `${label}: the cache is asked only after a failure with no status`);
    });
  }
}

// ---------------------------------------------------------------- A7: an abandoned search
for (const [name, hosted] of BOTH) {
  let late = null;
  const plan = (s) => (s.q.startsWith("a") ? { held: (answer) => { late = answer; } } : { after: s.q.startsWith("b") ? 3000 : 0 });
  await made(hosted, { plan }, async (clock, sends) => {
    const all = ["a", "b", "c"].map((q) => screening(clock, 0, rows(q, 1)));
    clock.at(12000, () => late());   // its answer comes while the second search is under way
    await clock.run();
    const label = `c344 A7 (${name} clock)`;
    const after = sends[1].at - sends[0].at;
    ok(after >= 1100 && after <= 11355, `${label}: the next send is ${after} ms after the abandoned one`);
    ok(sends[1].at < 12000 && sends[1].end > 12000 && sends[0].end === 12000, `${label}: the late answer comes while the next is under way`);
    ok(sends[2].at - sends[1].end >= 1100, `${label}: the late answer does not free the turn of the search under way`);
    ok(all.every((s) => s.done), `${label}: all three end`);
  });
}

// ---------------------------------------------------------------- A8: a broken character leaves no turn taken
await made(false, {}, async (clock, sends) => {
  const bad = screening(clock, 0, [{ name: "bad", address: "\uD800 broken street" }]);
  const next = screening(clock, 1, rows("a", 1));
  await clock.run();
  ok(bad.error instanceof URIError, `c344 A8: the broken name still fails as before: ${bad.error}`);
  ok(next.done && sends.length === 1 && sends[0].at < 1100, `c344 A8: the next search is not held up (sent at ${sends[0]?.at})`);
});

// ---------------------------------------------------------------- A9: one screening alone, the searches of before
// The list was printed by main's code before this change (08573d6f1a): with a country, a town, and a state.
const THREE_ROWS = () => [...rows("alpha", 1, { country: "Spain" }), ...rows("beta", 1, { city: "Betaville" }),
  ...rows("gamma", 1, { city: "Gammaville", state: "Gammashire", country: "France" })];
const MAIN_SEARCHES = ["alpha street 1|es", "alpha street 1, Spain|", "beta street 1, Betaville|", "Betaville|",
  "gamma street 1, Gammaville|fr", "gamma street 1, Gammaville, France|", "Gammaville|fr", "Gammaville, Gammashire|fr"];
for (const [name, hosted] of BOTH) {
  await made(hosted, {}, async (clock, sends) => {
    screening(clock, 0, THREE_ROWS());
    await clock.run();
    eq(sends.map((s) => `${s.q}|${s.cc}`), MAIN_SEARCHES, `c344 A9 (${name} clock): the same searches in the same order`);
    eq(sends.slice(1).map((s, i) => s.at - sends[i].end), Array(7).fill(1100), `c344 A9 (${name} clock): each 1,100 ms after the last answer`);
  });
}

// ---------------------------------------------------------------- A10: no working cache
for (const [name, hosted] of BOTH) {
  for (const cache of ["missing", "rejects"]) {
    await made(hosted, { cache, plan: (s) => (s.q.startsWith("a") ? { after: 400, broken: true } : { after: 400 }) }, async (clock, sends) => {
      const a = screening(clock, 0, rows("a", 1)), b = screening(clock, 0, rows("b", 1));
      await clock.run();
      const gap = sends[1].at - sends[0].end;
      ok(a.done && b.done && gap >= 1100 && sends[1].at < G.NOMINATIM.leaseMs,
        `c344 A10 (${name} clock, cache ${cache}): a failed search still gives the turn back (${gap} ms)`);
    });
  }
}
// With no working cache the copy is left with its own clock. A timer 7.9 s late still leaves the gap. One 10 s late does
// not: that is a known limit, said at outsideClock (http.js), and the gap it leaves is printed.
await made(true, { cache: "missing", plan: warmFirst }, async (clock, sends) => {
  await blocked(clock, 9000);
  ok(closest(sends.slice(1)) >= 1100, `c344 A10: no cache, a timer 7.9 s late, the gap holds: ${JSON.stringify(times(sends.slice(1)))}`);
});
await made(true, { cache: "missing", plan: warmFirst }, async (clock, sends) => {
  const all = await blocked(clock, 11100);
  console.log(`c344 for the build notes, known limit: no working cache and a copy blocked for 10 s, sends at ${JSON.stringify(times(sends.slice(1)))}`);
  ok(all.every((s) => s.done) && sends[3].at - sends[2].end >= 1100, "c344 A10: no cache, blocked for 10 s: all end, and the gap holds again after the next answer");
});

// ================================================================ Part B: the search's address as a setting
const keptRuntime = { ...RUNTIME };
const DEFAULT = "https://nominatim.openstreetmap.org/search";
const TAIL = "format=jsonv2&addressdetails=1&limit=40&accept-language=en";   // 40 matches since c338
const HOST = new URL(SITE).host;   // a host the engine already names
const SEARCH_OFF = "Address search is switched off on this server. Add latitude and longitude.";
const UNUSABLE = "NOMINATIM_URL is not a usable search address: address search is off";
// Runs `body` with the log's warnings kept, and returns them.
async function warnings(body) {
  const kept = console.warn, said = [];
  console.warn = (...a) => { said.push(a.map(String).join(" ")); };
  try { await body(); } finally { console.warn = kept; }
  return said;
}

try {
  // -------------------------------------------------------------- B1: unset, the request is the one of before
  // The address and the headers as main's code sent them (printed on 08573d6f1a before this change; c338, merged since,
  // raised the limit in the address from 10 to 40).
  const HEADERS = '{"User-Agent":"climate-risk-mcp/2.0 (+https://github.com/air-and-flood-consultants/climate-risk-mcp)","Accept":"application/json"}';
  for (const [label, env] of [["unset", {}], ["empty", { NOMINATIM_URL: "" }], ["spaces", { NOMINATIM_URL: "   " }]]) {
    configure(env);
    await made(false, {}, async (clock, sends) => {
      screening(clock, 0, rows("alpha", 1, { country: "Spain" }));   // an empty answer: searched with the country, then without
      await clock.run();
      eq(sends.map((s) => [s.url, JSON.stringify(s.headers)]), [
        [`${DEFAULT}?${TAIL}&countrycodes=es&q=alpha%20street%201`, HEADERS],
        [`${DEFAULT}?${TAIL}&q=alpha%20street%201%2C%20Spain`, HEADERS],
      ], `c344 B1 (${label}): the address and headers, character for character`);
    });
  }

  // -------------------------------------------------------------- B2: which values are used
  const TABLE = [
    [undefined, DEFAULT], ["", DEFAULT], ["   ", DEFAULT],
    [`https://${HOST}/search/`, `https://${HOST}/search`], [`  https://${HOST}/search  `, `https://${HOST}/search`],
    [`https://${HOST}/maps/search`, `https://${HOST}/maps/search`],
    ["http://localhost:8080/search", "http://localhost:8080/search"], ["http://127.0.0.1:8080/search", "http://127.0.0.1:8080/search"],
    ["http://[::1]:8080/search", "http://[::1]:8080/search"],
    [`http://${HOST}/search`, null], [`https://${HOST}/`, null], [`https://${HOST}/search?key=1`, null], [`https://${HOST}/search?`, null],
    [`https://${HOST}/search#part`, null], [`https://name:word@${HOST}/search`, null], ["off", null],
  ];
  await warnings(async () => {
    for (const [value, want] of TABLE) {
      configure({ NOMINATIM_URL: value });
      eq(RUNTIME.searchUrl, want, `c344 B2: NOMINATIM_URL ${JSON.stringify(value)}`);
    }
  });
  configure({ NOMINATIM_URL: `https://${HOST}/maps/search` });
  await made(false, {}, async (clock, sends) => {
    screening(clock, 0, rows("alpha", 1));
    await clock.run();
    eq(sends.map((s) => s.url), [`https://${HOST}/maps/search?${TAIL}&q=alpha%20street%201`], "c344 B2: the search goes to the address set, the rest as before");
  });

  // -------------------------------------------------------------- B3: switched off
  configure({});
  const value = "not-an-address-7f3";
  const said = await warnings(() => { configure({ NOMINATIM_URL: value }); configure({ NOMINATIM_URL: value }); });
  eq(said, [UNUSABLE], "c344 B3: the log says it once in two calls");
  ok(!said.join().includes(value), "c344 B3: the log does not hold the value");
  await made(false, {}, async (clock, sends) => {
    const s = screening(clock, 0, [...rows("alpha", LIMITS.maxGeocode + 1), { name: "point", latitude: 51.952, longitude: 4.045 }]);
    await clock.run();
    ok(s.done && sends.length === 0, `c344 B3: no search is made (${sends.length})`);
    eq([...new Set(s.list.slice(0, -1).map((a) => a.problem))], [SEARCH_OFF], "c344 B3: every address row says so, and none counts towards the limit");
    eq(s.list.at(-1).location?.precision, "coordinates", "c344 B3: a row with coordinates is placed");
  });
  const realFetch = globalThis.fetch, tried = [];
  globalThis.fetch = async (url) => { tried.push(String(url)); return new Response("[]", { headers: { "content-type": "application/json" } }); };
  const gap = NOMINATIM.gapMs;
  NOMINATIM.gapMs = 0;
  try {
    const point = { name: "Rotterdam DC", latitude: 51.952, longitude: 4.045 };
    configure({});
    const before = buildResult(await screenPortfolio([{ ...point }], fakeEnv(), {}), "2027-01-02");
    await warnings(() => configure({ NOMINATIM_URL: "off" }));
    const run = await screenPortfolio([{ ...point }, { name: "by address", address: "alpha street 1" }], fakeEnv(), {});
    const after = buildResult(run, "2027-01-02");
    ok(!!before.full.assets[0].overall, "c344 B3: the row with coordinates is scored");
    eq(after.full.assets[0], before.full.assets[0], "c344 B3: a row with coordinates is scored as before");
    eq([run.geocoded, tried.length], [0, 0], "c344 B3: nothing is looked up");

    // ------------------------------------------------------------ B4: nothing in a request sets the address
    const other = `${SITE}/search`;
    const env = fakeEnv();
    const post = (path, body) => worker.fetch(new Request(new URL(path, SITE), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), env);
    await post("/api/screen", { NOMINATIM_URL: other, assets: [{ name: "a", address: "alpha street 1", NOMINATIM_URL: other }] });
    await post("/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call",
      params: { name: "screen_climate_risk", arguments: { NOMINATIM_URL: other, assets: [{ name: "b", address: "beta street 2", NOMINATIM_URL: other }] } } });
    eq(tried, [`${DEFAULT}?${TAIL}&q=alpha%20street%201`, `${DEFAULT}?${TAIL}&q=beta%20street%202`],
      "c344 B4: NOMINATIM_URL in a request's body, on an asset or in the tool's arguments changes nothing");
  } finally {
    globalThis.fetch = realFetch;
    NOMINATIM.gapMs = gap;
  }

  // -------------------------------------------------------------- B5: the local build passes it on
  const set = `https://${HOST}/search`;
  eq([nodeEnv({ NOMINATIM_URL: set }, () => {}).NOMINATIM_URL, nodeEnv({}, () => {}).NOMINATIM_URL], [set, ""], "c344 B5: nodeEnv passes NOMINATIM_URL on");
} finally {
  configure({});
  Object.assign(RUNTIME, keptRuntime);
}
