/* The reading tools, tested in a real browser.
 *
 *   npm test
 *
 * Every bug in the share sheet, the progress line and the quote tools so far was caught by
 * someone clicking through by hand, and `npm run check` cannot see any of them: it reads
 * content, not behaviour. This drives headless Chrome through the built site — an entry
 * page and the library's reader — and fails if what a reader would meet is wrong.
 *
 * What it holds the pages to:
 *   - sharing links the entry's own page (never the #hash), and the X text fits
 *   - a shared quote is credited "The Commodore Press, on <entry>" and never set under the
 *     subject's name — the house does not invent quotations, by layout or otherwise
 *   - a selected passage is quoted verbatim, in whole words, with a link to the passage
 *   - the progress line reaches "Finished", and the browser remembers it
 *   - the library and the entry page agree on the minutes and on what to read next
 *   - every Life's minutes are its own page's on the Lives shelf, in search, on the contents page
 *     and on the Captain of the day; a Log piece's on its page, the listing and the contents
 *     (from a fixture, while nothing is published), and a draft's nowhere
 *   - the front door's arrow keys leave a focused control alone
 *   - Esc closes only what is open — the share sheet, then the reader, and a selected
 *     passage is let go before anything closes — and never takes the reader off the page;
 *     on the Atlas it shuts the drawer, then a lit lesson
 *   - the front door's first screen holds the headline and the Captain of the day, at 1440×900
 *     and at 375×812; the Lives' faces follow, then the key and the Atlas, and its one count is
 *     the corrections, opening the record it counts
 *   - every face is a link to its own page; a plain click opens the reader in place,
 *     a Cmd-click is left to the browser; nothing on the front door leads to a retired title
 *   - the key's Lives line counts what this browser has finished and started, and is silent
 *     for a first visitor
 *   - the keep line on the Captain card is credited to the Press, never set beside the face alone
 *   - a face opening its life lifts off the wall at its own size and turns into the reader's
 *     book, and closing brings it back to the face
 *   - a face opens its life over the page it is on, and closing it returns the reader to the
 *     same place; a book off the screen does not fly in
 *   - a face, the Captain's plate and a book each give under a press, and a first open holds
 *     that look until the reader is up
 *   - a book flying to or from the reader turns round where it is when the reader changes its
 *     mind: one book in the air, never two
 *   - closing a life finished in this open presses its read mark into that one book, once, after
 *     the book is home, and the key's tally ticks over; a reload, a life already finished and
 *     reduced motion press nothing
 *   - a life's reader prints its own permanent №
 *   - every retired title's page says, above its text, that the Press is retired
 * and, without a browser, that every entry page's share link, end block and read-next link
 * are present and resolve.
 *
 * Runs on dist/, so build first (`npm run ship` does). Needs Chrome, found by
 * tools/chrome.mjs; without it the browser half is skipped and says so. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { CHROME } from "./chrome.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = (...a) => path.join(ROOT, "dist", ...a);
const g = "\x1b[32m", r = "\x1b[31m", y = "\x1b[33m", d = "\x1b[2m", x = "\x1b[0m";
let failed = 0;
const report = (group, results) => {
  console.log(`\n  ${group}`);
  for (const t of results) {
    if (!t.ok) failed++;
    console.log(`    ${t.ok ? g + "✓" : r + "✗"}${x} ${t.n}${!t.ok && t.d ? `${d} — ${t.d}${x}` : ""}`);
  }
};

if (!fs.existsSync(dist("index.html"))) { console.error("\n  No dist/ — run `npm run build` first.\n"); process.exit(1); }

/* ---------- every entry page, without a browser ---------- */
{
  const res = [];
  const pages = ["t", "l"].flatMap(k => fs.readdirSync(dist(k)).map(id => [k, id]));
  const bad = { conf: [], end: [], next: [], share: [] };
  for (const [k, id] of pages) {
    const html = fs.readFileSync(dist(k, id, "index.html"), "utf8");
    const canon = (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
    const conf = JSON.parse((html.match(/Reading\.page\((\{.*?\})\)<\/script>/s) || [, "{}"])[1]);
    if (!canon || conf.url !== canon || conf.key !== `${k}/${id}`) bad.conf.push(id);
    if ((html.match(/id="rend"/g) || []).length !== 1) bad.end.push(id);
    if (!/<nav class="top entry"[^]*?data-rs="share"/.test(html)) bad.share.push(id);
    const next = (html.match(/<a class="rs-next" href="([^"]+)"/) || [])[1];
    if (!next || !fs.existsSync(path.join(dist(k, id), next, "index.html"))) bad.next.push(`${id} → ${next}`);
  }
  const t = (n, list) => res.push({ n: `${n} (${pages.length} pages)`, ok: !list.length, d: list.slice(0, 5).join(", ") });
  t("share links name the page's own canonical URL", bad.conf);
  t("a Share button in every top bar", bad.share);
  t("exactly one end-of-entry block", bad.end);
  t("every Read next link opens a page that exists", bad.next);
  /* Listen: every episode a Life lists is printed, linked, on its page and in the library's
     reader — a field the build forgot to carry would drop the episodes without a word */
  const LD = path.join(ROOT, "content/lives"), lib = fs.readdirSync(dist()).find(f => /^library\.[0-9a-f]+\.js$/.test(f));
  const libText = lib ? fs.readFileSync(dist(lib), "utf8") : "", lost = [];
  let nListen = 0;
  for (const f of fs.readdirSync(LD).filter(f => f.endsWith(".json"))) {
    const L = JSON.parse(fs.readFileSync(path.join(LD, f), "utf8"));
    if (!L.listen) continue;
    nListen++;
    const sec = (fs.readFileSync(dist("l", L.id, "index.html"), "utf8").match(/<section class="s[^"]*" id="s-listen">[^]*?<\/section>/) || [""])[0];
    for (const e of L.listen) {
      if (!sec.includes(`href="${e.u}"`)) lost.push(`${L.id} page: ${e.u}`);
      if (!libText.includes(JSON.stringify(e.u))) lost.push(`${L.id} reader: ${e.u}`);
    }
  }
  res.push({ n: `every Listen episode is linked on its page and in the reader (${nListen} lives)`, ok: !lost.length, d: lost.slice(0, 5).join(", ") });
  report("Entry pages", res);
}

/* ---------- typographic quotes, on everything a reader can open ----------
   The build sets them (build/typeset.mjs). A straight quote here means prose reached a page
   by a road that skips it — a new field, a new template, a new page. */
{
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const seen = [];
  const visible = html => html.replace(/<(script|style)\b[^]*?<\/\1>/gi, " ").replace(/<[^>]*>/g, " ")
    .replace(/&(quot|#34|#x22);/gi, '"').replace(/&(apos|#39|#x27);/gi, "'");
  const around = (txt, i) => txt.slice(Math.max(0, i - 30), i + 30).replace(/\s+/g, " ").trim();
  for (const f of walk(dist()).filter(f => f.endsWith(".html"))) {
    const txt = visible(fs.readFileSync(f, "utf8")), i = txt.search(/['"]/);
    if (i >= 0) seen.push(`${path.relative(dist(), f)}: …${around(txt, i)}…`);
  }
  // the entries' bodies, as the library's reader prints them
  const { NOT_PROSE } = await import("../build/typeset.mjs");
  for (const f of fs.readdirSync(dist()).filter(f => /^library\.[0-9a-f]+\.js$/.test(f))) {
    const data = JSON.parse(fs.readFileSync(dist(f), "utf8").replace(/^[^(]*\(/, "").replace(/\);?\s*$/, ""));
    const check = (n, k, at) => {
      if (typeof n === "string") { const txt = visible(n), i = txt.search(/['"]/); if (i >= 0 && !NOT_PROSE.has(k)) seen.push(`${f} ${at}: …${around(txt, i)}…`); }
      else if (Array.isArray(n)) n.forEach((v, j) => check(v, k, at));
      else if (n && typeof n === "object") for (const [kk, v] of Object.entries(n)) check(v, kk, at ? at : kk);
    };
    for (const kind of ["press", "lives"]) for (const [id, b] of Object.entries(data[kind] || {})) check(b, "", `${kind}/${id}`);
  }
  report("Typography", [{ n: "no straight quote reaches a page a reader can open", ok: !seen.length, d: `${seen.length} — ${seen.slice(0, 3).join(" · ")}` }]);
}

/* ---------- a retired title says so ----------
   The Press was retired on 2026-10-14 and its pages kept, so a link anyone holds still opens.
   A page that kept quiet about it would read as a live part of the library. */
{
  const ids = fs.readdirSync(dist("t")), quiet = ids.filter(id => !/<p class="retired">[^<]*retired/.test(fs.readFileSync(dist("t", id, "index.html"), "utf8")));
  report("Retired titles", [{ n: `every retired title's page says the Press is retired (${ids.length} pages)`, ok: ids.length > 0 && !quiet.length, d: quiet.slice(0, 5).join(", ") }]);
}

/* ---------- one reading time per entry ----------
   An entry's minutes print in the reader, on its own page, on the Lives shelf, in search, on the
   contents page and on the Captain of the day; a Log piece's on its page, the Log's listing and
   the contents page. They are counted once (build/minutes.mjs), so two places can only disagree
   if someone writes a second count. This holds the contents page to every Life's own page here,
   and the shelf, search and the Captain in the browser below. The Log has published nothing yet,
   so its pages are built from a fixture: one published piece and one draft, which must print
   nowhere. */
const PAGE_MINS = Object.fromEntries(fs.readdirSync(dist("l")).map(id => {
  const html = fs.readFileSync(dist("l", id, "index.html"), "utf8");
  const conf = JSON.parse((html.match(/Reading\.page\((\{.*?\})\)<\/script>/s) || [, "{}"])[1]);
  return [id, conf.mins];
}));
{
  const res = [], contents = fs.readFileSync(dist("contents", "index.html"), "utf8");
  const listed = Object.fromEntries([...contents.matchAll(/<a href="\.\.\/l\/([^/]+)\/">[^]*?data-mins="(\d+)">(\d+) min</g)].map(m => [m[1], [+m[2], +m[3]]]));
  const off = Object.entries(PAGE_MINS).filter(([id, m]) => !listed[id] || listed[id][0] !== m || listed[id][1] !== m)
    .map(([id, m]) => `${id}: contents ${listed[id] ? listed[id][1] : "none"}, its page ${m}`);
  res.push({ n: `the contents page prints every Life's own minutes (${Object.keys(PAGE_MINS).length} lives)`, ok: Object.keys(PAGE_MINS).length > 0 && !off.length, d: off.slice(0, 4).join(" · ") });

  const { publishedLog, loadLog, readText } = await import("../build/log.mjs");
  const { minutesFor } = await import("../build/minutes.mjs");
  const { writeLog, writeContents } = await import("../build/pages.mjs");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cp-log-"));
  try {
    fs.mkdirSync(path.join(tmp, "content/log"), { recursive: true }); fs.mkdirSync(path.join(tmp, "dist"));
    const para = n => Array.from({ length: n }, (_, i) => `word${i % 7} the [linked](lives:charles-darwin) line`).join(" ");   // four words a reader reads
    fs.writeFileSync(path.join(tmp, "content/log/2026-11-01-a-published-piece.md"),
      `---\ntitle: A published piece\ndate: 2026-11-01\ndek: What it argues.\nstatus: published\n---\n${para(260)}\n\n## A heading\n\n- ${para(40)}\n\n## Sources\n\n- ${para(400)}\n`);
    fs.writeFileSync(path.join(tmp, "content/log/2026-11-02-a-draft.md"),
      `---\ntitle: A draft that must not print\ndate: 2026-11-02\ndek: Not yet.\nstatus: draft\n---\n${para(90)}\n`);
    const pieces = publishedLog(tmp), all = loadLog(tmp), pub = pieces[0], draft = all.find(x => !x.published);
    const want = minutesFor(readText(pub.body));
    writeLog({ ROOT: tmp, SITE: "https://example.org", pieces, BOOKS: [], ADJACENT: [], LIVES: [], PRINCIPLES: [], hasAbout: false, NEWS: {} });
    writeContents({ ROOT: tmp, SITE: "https://example.org", BOOKS: [], ADJACENT: [], LIVES: [], LOG: pieces });
    const piece = fs.readFileSync(path.join(tmp, "dist/log", pub.slug, "index.html"), "utf8");
    const list = fs.readFileSync(path.join(tmp, "dist/log/index.html"), "utf8");
    const cont = fs.readFileSync(path.join(tmp, "dist/contents/index.html"), "utf8");
    // 300 phrases of four words and a heading: 1,202 words read, so 6 minutes; counting the Sources
    // list's 1,600 as well would make it 13, and the raw Markdown the same
    res.push({ n: "a Log piece counts its prose, not its Sources list", ok: want === 6 && minutesFor(pub.body) === 13, d: `${want} min (the raw file: ${minutesFor(pub.body)})` });
    res.push({ n: "a Log piece's page prints its minutes, in mono, under the byline", ok: piece.includes(`<p class="rt" data-mins="${want}">${want} min read</p>`) && /\.rt\{font:var\(--fs-1\)\/1\.4 var\(--mono\)/.test(piece), d: (piece.match(/<p class="rt"[^<]*<\/p>/) || ["no .rt line"])[0] });
    res.push({ n: "the Log's listing prints the same minutes beside the date", ok: list.includes(`<span data-mins="${want}">${want} min read</span>`), d: (list.match(/<span class="d">[^]*?<\/span><\/span>/) || ["no date line"])[0] });
    res.push({ n: "the contents page prints the same minutes for the piece", ok: cont.includes(`<span class="m" data-mins="${want}">${want} min</span>`), d: "" });
    const leaked = [piece, list, cont].some(h => h.includes("must not print")) || fs.existsSync(path.join(tmp, "dist/log", draft.slug));
    res.push({ n: "a draft prints nowhere: no page, no line in the listing or the contents", ok: draft && !leaked, d: leaked ? "the draft reached a page" : "" });
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  report("Reading times", res);
}

/* ---------- no page lets the device choose dusk ---------- */
{
  const files = [dist("index.html"), ...["t", "l"].flatMap(k => fs.readdirSync(dist(k)).map(id => dist(k, id, "index.html")))];
  const follow = files.filter(f => /prefers-color-scheme\s*:\s*dark/.test(fs.readFileSync(f, "utf8"))).map(f => path.relative(dist(), f));
  report("Paper by default", [{ n: `no page follows the device's dark setting (${files.length} pages)`, ok: !follow.length, d: follow.slice(0, 5).join(", ") }]);
}

/* ---------- in the browser ---------- */
const HARNESS = String.raw`
<script>
window.__run = async function (tests) {
  const R = [], t = (n, ok, det) => R.push({ n, ok: !!ok, d: det === undefined ? "" : String(det).slice(0, 180) });
  const wait = ms => new Promise(res => setTimeout(res, ms));
  window.prompt = (m, v) => { window.__copied = v; };
  // Chrome's --dump-dom mode never paints, so requestAnimationFrame never fires and the
  // progress line (which updates on frames) would sit at "N min read" forever. A timer
  // stands in for the frame; the page's own logic is unchanged.
  window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), 16);
  // A flight is timed by the harness, never by the document's clock. Under --virtual-time-budget
  // that clock is not the page's: it stands still between the frames Chrome happens to produce,
  // then leaps (330ms ahead of performance.now() in one frame, measured 2026-11-25), so a 560ms
  // flight home could land before the test's next line ran. Any looping animation (the Captain's
  // breath) keeps frames coming and makes the leaps more frequent. So every animation the page
  // starts with animate() is held still, and a 16ms timer moves it on 16ms at its own rate and
  // direction, finishing it at its end: the page's finished promise, finish() and playbackRate
  // turn-round are exactly what a reader's browser runs, on one clock instead of two.
  window.__clock = () => {
    const held = new Set(), animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) { const a = animate.apply(this, args); a.pause(); held.add(a); return a; };
    setInterval(() => held.forEach(a => {
      if (a.playState !== "paused") { held.delete(a); return; }   // finished, or finished by the page
      const end = a.effect.getComputedTiming().endTime, next = a.currentTime + 16 * a.playbackRate;
      if (a.playbackRate > 0 ? next >= end : next <= 0) a.finish(); else a.currentTime = next;
    }), 16);
  };
  try { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: v => { window.__copied = v; return Promise.resolve(); } } }); } catch (e) {}
  const esc = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  // what a reader presses is at least 24px each way at a desk and 44px tall on a phone. Exempt: a
  // link set inside a running sentence (WCAG's inline exception), the spines (a book is as wide as
  // a book), and the skip link, which only appears on focus. Returns what falls short.
  window.__targets = root => {
    const minH = innerWidth < 600 ? 44 : 24;
    return [...root.querySelectorAll("a, button, summary, input, select, [role=button]")].filter(e => {
      if (!e.offsetParent || e.closest(".rk, .skip, .reader:not(.on)")) return false;
      if (innerWidth < 600 && e.closest(".foot .keys")) return false;   // keyboard hints: a real phone hides them (hover:none); this frame cannot say it is one
      const inSentence = /^inline/.test(getComputedStyle(e).display) && [...e.parentElement.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1);
      const b = e.getBoundingClientRect(); return b.width > 0 && !inSentence && (b.height < minH || b.width < 24);
    }).map(e => { const b = e.getBoundingClientRect(); return (e.getAttribute("aria-label") || e.textContent).trim().replace(/\s+/g, " ").slice(0, 24) + " " + Math.round(b.width) + "×" + Math.round(b.height); });
  };
  try { await tests(t, wait, esc); } catch (e) { t("the test ran to the end", false, e && e.stack || e); }
  const out = document.createElement("script"); out.type = "application/json"; out.id = "__results";
  out.textContent = JSON.stringify(R).replace(/</g, "\\u003c"); document.body.appendChild(out);
  if (parent !== window) parent.postMessage({ __results: R }, "*");   // run in a frame of a set size: see drive()
};
</script>`;

/* Select text inside a paragraph and return the pill's quote, the way a reader would. */
const QUOTE = String.raw`
// Esc must never take a reader off the page. A page that navigates away ends this script,
// so a left page also shows up as "no results came back"; this names it when it can.
async function staysPut(t, wait, name, href) {
  await wait(3000);
  t(name, location.href === href, "address is now " + location.href);
}
async function escSelection(t, wait, esc, p, stillOpen) {
  const tn = [...p.childNodes].find(n => n.nodeType === 3 && n.data.length > 40);
  const rg = document.createRange(); rg.setStart(tn, 0); rg.setEnd(tn, 30);
  getSelection().removeAllRanges(); getSelection().addRange(rg);
  document.dispatchEvent(new Event("selectionchange")); await wait(700);
  const href = location.href;
  esc(); await wait(150);
  t("Esc with a passage selected lets go of the selection", getSelection().isCollapsed || !getSelection().rangeCount);
  t("…and closes nothing else", !document.querySelector("dialog[open]") && !document.querySelector(".rs-pill") && stillOpen(), "something else closed");
  await staysPut(t, wait, "…and keeps the reader on the page", href);
}
async function quotePassage(t, wait, p, credit) {
  const tn = [...p.childNodes].find(n => n.nodeType === 3 && n.data.length > 70);
  if (!tn) return t("a paragraph long enough to quote", false);
  const rg = document.createRange(); rg.setStart(tn, 3); rg.setEnd(tn, 60);
  getSelection().removeAllRanges(); getSelection().addRange(rg);
  document.dispatchEvent(new Event("selectionchange")); await wait(700);
  const pill = document.querySelector(".rs-pill");
  t("selecting a passage offers Share quote", pill);
  if (!pill) return;
  pill.querySelector("[data-a=share]").click(); await wait(150);
  const dl = document.querySelector("dialog[open]"), q = dl.querySelector(".rs-q").textContent.replace(/^“|”$/g, "");
  const text = p.textContent.replace(/\s+/g, " "), i = text.indexOf(q);
  t("the quote is verbatim from the page", i >= 0, q);
  t("the quote starts and ends on whole words", i >= 0 && (i === 0 || !/[\w’']/.test(text[i - 1])) && !/[\w’']/.test(text[i + q.length] || " "), q);
  t("the passage link points into the entry's own page", /\/#:~:text=/.test(dl.querySelector("input").value), dl.querySelector("input").value);
  t("the quote is credited to the Press, on the entry", dl.querySelector(".rs-by").textContent === "— " + credit, dl.querySelector(".rs-by").textContent);
  // Bluesky refuses a post over 300 characters and counts the link whole
  const bs = dl.querySelector('a[href^="https://bsky.app/intent/compose"]');
  const post = bs ? new URL(bs.href).searchParams.get("text") : "";
  t("the Bluesky post fits in 300 characters, with the link and the credit", bs && [...post].length <= 300 && /https?:\/\/\S+$/.test(post) && post.includes(credit), post.length + ": " + post);
}`;

const ENTRY = (credit) => String.raw`
<script>${QUOTE}
addEventListener("load", () => setTimeout(() => __run(async (t, wait, esc) => {
  const canon = document.querySelector("link[rel=canonical]").href;
  t("the reading tools load", typeof Reading === "object");
  // the reader chose dusk in the library (seeded before load): the shared page opens at dusk, and says so
  t("an entry page opens in the reader's stored choice", document.documentElement.dataset.theme === "dark" && getComputedStyle(document.body).backgroundColor === "rgb(28, 26, 22)", document.documentElement.dataset.theme + " / " + getComputedStyle(document.body).backgroundColor);
  const esw = document.querySelector(".dusk-sw");
  t("…and carries the same Dusk switch, pressed", esw && esw.getAttribute("aria-pressed") === "true");
  // left part-read (seeded before the page loaded): the offer is a line in the flow, never over the text
  const rs = document.querySelector(".rs-resume");
  t("a part-read entry offers to continue", rs);
  if (rs) {
    t("…in the text's flow, not floating over it", getComputedStyle(rs).position === "static" && document.querySelector("main").contains(rs), getComputedStyle(rs).position);
    // --dump-dom never animates a smooth scroll, so the target is taken from the call and jumped to
    const jump = window.scrollTo; let asked = null;
    window.scrollTo = o => { asked = o; jump.call(window, { top: o.top, behavior: "auto" }); };
    rs.querySelector("[data-a=go]").click(); await wait(300); window.scrollTo = jump;
    t("…and Continue takes the reader back to their place", asked && asked.top > 200 && scrollY > 200 && !document.querySelector(".rs-resume"), "asked for " + (asked && Math.round(asked.top)) + ", at " + scrollY);
    scrollTo(0, 0); await wait(200);
  }
  t("the scripts-off links are hidden when scripts run", [...document.querySelectorAll(".rs-nojs")].every(e => getComputedStyle(e).display === "none"));
  const top = document.querySelector(".top [data-rs=share]");
  t("Share is visible in the top bar", top && getComputedStyle(top).display !== "none");
  top.click(); await wait(150);
  let dl = document.querySelector("dialog[open]");
  t("Share opens the sheet", dl);
  t("the sheet links the entry's own page", dl.querySelector("input").value === canon, dl.querySelector("input").value);
  const xl = [...dl.querySelectorAll("a")].find(a => a.textContent === "X"), xt = new URL(xl.href).searchParams.get("text");
  t("the X text leaves room for the link", xt.length <= 256, xt.length + " characters");
  dl.querySelector("[data-a=link]").click(); await wait(80);
  t("Copy link copies the page's address", window.__copied === canon, window.__copied);
  const href = location.href;
  esc(); await wait(80);
  t("Escape closes the sheet", !document.querySelector("dialog[open]"));
  await staysPut(t, wait, "…and keeps the reader on the page", href);
  const line = document.querySelector("[data-rs=line]");
  if (line) {
    line.click(); await wait(150); dl = document.querySelector("dialog[open]");
    t("the keep line is credited to the Press, on the entry", dl.querySelector(".rs-by").textContent === "— " + ${JSON.stringify(credit)}, dl.querySelector(".rs-by").textContent);
    t("no name is set under a quote", !dl.querySelector(".rs-t"));
    esc(); await wait(80);
  }
  await quotePassage(t, wait, document.querySelector(".essay p"), ${JSON.stringify(credit)});
  esc(); await wait(80);
  await escSelection(t, wait, esc, document.querySelector(".essay p"), () => true);
  scrollTo(0, document.documentElement.scrollHeight); dispatchEvent(new Event("scroll")); await wait(400);
  t("reading to the end says Finished", document.getElementById("rleft").textContent === "Finished ✓", document.getElementById("rleft").textContent + " at scrollY " + scrollY + " of " + document.documentElement.scrollHeight + ", dialog open: " + !!document.querySelector("dialog[open]"));
  t("…and says it in Garamond: a word is not data", !getComputedStyle(document.getElementById("rleft")).fontFamily.includes("Plex"), getComputedStyle(document.getElementById("rleft")).fontFamily);
  // the end of an entry once offered five ways to pass it on; Copy link lives in the share sheet
  { const b = [...document.querySelectorAll(".rs-end .rs-row button")].filter(e => e.offsetParent);
    t("the end of an entry has one share button", b.length === 1 && /Share this entry/.test(b[0].textContent), b.map(e => e.textContent).join(", ")); }
  const mem = JSON.parse(localStorage.getItem("cp-read") || "{}");
  t("the browser remembers the entry was finished", Object.values(mem).some(v => v.d === 1), JSON.stringify(mem));
  // nothing open, nothing selected: Esc has nothing to do, and must not leave the site
  getSelection().removeAllRanges(); const here = location.href;
  esc(); await wait(150);
  await staysPut(t, wait, "Esc with nothing open keeps the reader on the page", here);
}), 300));
</script>`;

/* An entry page is the link other people receive, often on a phone: its targets are measured
   at a desk and at 375px, the same rule as the library's. */
const TARGETS = where => String.raw`
<script>
addEventListener("load", () => setTimeout(() => __run(async (t, wait) => {
  await wait(300);
  const s = __targets(document.body);
  t("every target on ${where} is " + (innerWidth < 600 ? 44 : 24) + "px tall (" + innerWidth + "×" + innerHeight + ")", !s.length, s.slice(0, 6).join(" · "));
}), 600));
</script>`;

const LIBRARY = (kind, id, credit, want) => String.raw`
<script>${QUOTE}
addEventListener("load", () => setTimeout(() => __run(async (t, wait, esc) => {
  openReader(${JSON.stringify(kind)}, ${JSON.stringify(id)}); await wait(900);
  const sheet = document.getElementById("sheet"), reader = document.getElementById("reader");
  t("the reader opens the entry", current === ${JSON.stringify(id)});
  const rq = sheet.innerText.search(/['"]/);
  t("no straight quote in the reader", rq < 0, rq < 0 ? "" : "…" + sheet.innerText.slice(Math.max(0, rq - 30), rq + 30) + "…");
  const shelfN = [...sheet.querySelectorAll(".rmeta div")].map(d => d.textContent).find(x => /№/.test(x)) || "";
  // a life carries its own permanent number (content/lives/*.json \`no\`)
  { const no = LIVES.find(b => b.id === ${JSON.stringify(id)}).no; t("the reader prints the life's own number", shelfN.endsWith("№ " + no), shelfN + " — the life is № " + no); }
  t("the reader and the entry page print the same minutes", +document.getElementById("rleft").dataset.mins === ${want.mins}, document.getElementById("rleft").dataset.mins + " vs ${want.mins}");
  t("the reader and the entry page recommend the same next read", sheet.querySelector(".rs-next .rs-nt").textContent.trim() === ${JSON.stringify(want.next)}, sheet.querySelector(".rs-next .rs-nt").textContent);
  sheet.querySelector(".rbar .rs-go").click(); await wait(150);
  let dl = document.querySelector("dialog[open]");
  t("Share in the reader links the entry's own page, not the #hash", dl && dl.querySelector("input").value === ${JSON.stringify(want.url)}, dl && dl.querySelector("input").value);
  const href = location.href;
  esc(); await wait(80);
  t("Escape closes the sheet and leaves the reader open", !document.querySelector("dialog[open]") && current === ${JSON.stringify(id)});
  await staysPut(t, wait, "…and keeps the reader on the page", href);
  const line = sheet.querySelector(".rs-lineshare");
  if (line) {
    line.click(); await wait(150); dl = document.querySelector("dialog[open]");
    t("the keep line is credited to the Press, on the entry", dl.querySelector(".rs-by").textContent === "— " + ${JSON.stringify(credit)}, dl.querySelector(".rs-by").textContent);
    esc(); await wait(80);
  }
  await quotePassage(t, wait, sheet.querySelector(".rbody .copy p"), ${JSON.stringify(credit)});
  esc(); await wait(80);
  await escSelection(t, wait, esc, sheet.querySelector(".rbody .copy p"), () => current === ${JSON.stringify(id)});
  reader.scrollTop = reader.scrollHeight; reader.dispatchEvent(new Event("scroll")); await wait(400);
  t("reading to the end says Finished", document.getElementById("rleft").textContent === "Finished ✓", document.getElementById("rleft").textContent + " at scrollTop " + reader.scrollTop + " of " + reader.scrollHeight + ", dialog open: " + !!document.querySelector("dialog[open]"));
  t("…and says it in Garamond: a word is not data", !getComputedStyle(document.getElementById("rleft")).fontFamily.includes("Plex"), getComputedStyle(document.getElementById("rleft")).fontFamily);
  // the end of an entry once offered five ways to pass it on; Copy link lives in the share sheet
  { const b = [...document.querySelectorAll(".rs-end .rs-row button")].filter(e => e.offsetParent);
    t("the end of an entry has one share button", b.length === 1 && /Share this entry/.test(b[0].textContent), b.map(e => e.textContent).join(", ")); }
  const onSite = location.origin + location.pathname;
  esc(); await wait(1000);
  t("Esc in the reader closes the reader", current === null, "still reading " + current);
  await wait(3000);
  t("…and keeps the reader on the site", location.origin + location.pathname === onSite, "address is now " + location.href);
  const slot = document.querySelector("#livesShelf .slot[data-id=" + ${JSON.stringify(JSON.stringify(id))} + "]");
  t("a finished entry is marked Read on its shelf", slot && slot.classList.contains("read"));
  go("home"); await wait(500);
  t("the front door keeps the bare address, the one a reader shares", location.hash === "", "address ends " + location.hash);
  const nb = document.querySelector("#nav .navbtn"); nb.focus();
  nb.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); await wait(500);
  t("on the front door, arrows leave a focused button alone", wing === "home", "went to " + wing);
  nb.blur(); document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); await wait(600);
  t("on the front door, arrows with nothing focused open the Lives shelf", wing === "lives", "went to " + wing);
  // Esc closes what is open on every wing, not only the reader: the Atlas drawer, a lesson lit
  // on the chart — one per press, and never leaves the page
  go("atlas"); await wait(800);
  selectIsle(PRINCIPLES[0].id); openDrawer(PEOPLE[0]); await wait(300);
  esc(); await wait(150);
  t("on the Atlas, Esc closes the drawer first and leaves the lesson lit", !document.getElementById("drawer").classList.contains("on") && isleSel === PRINCIPLES[0].id, "drawer on: " + document.getElementById("drawer").classList.contains("on") + ", lesson: " + isleSel);
  esc(); await wait(150);
  t("…and the next Esc lets go of the lesson", isleSel === null, "still lit: " + isleSel);
  esc(); await wait(150);
  t("…and one more, with nothing open, stays on the Atlas", wing === "atlas", "went to " + wing);
}), 600));
</script>`;

/* A face becomes its book. Opening a life from its portrait used to fade the reader in from
   nowhere: the face it came from played no part. Now the portrait lifts off the wall at its own
   size, rides the book to the reader and gives way to the cover; closing brings it home. */
const FACEFLIGHT = String.raw`
<script>
addEventListener("load", () => setTimeout(() => __run(async (t, wait) => {
  __clock();   // the harness times the flights: see HARNESS
  await loadLibrary(); go("home", false); await wait(300);
  const face = document.querySelectorAll("a.wface")[3], pic = face.querySelector(".fp-img"), id = face.dataset.open.split(":")[1];
  face.scrollIntoView({ block: "center" }); await wait(200);
  const ghost = () => document.querySelector("#flip .ghostwrap"), n = () => document.querySelectorAll("#flip .ghostwrap").length;
  const pr = pic.getBoundingClientRect();
  face.click();
  for (let i = 0; i < 60 && !ghost(); i++) await wait(5);
  const g0 = ghost() && ghost().getBoundingClientRect();
  t("a face lifts off the wall at its own size and place", g0 && Math.abs(g0.left - pr.left) < 6 && Math.abs(g0.top - pr.top) < 6 && Math.abs(g0.width - pr.width) < 6 && Math.abs(g0.height - pr.height) < 6,
    g0 ? "starts " + [g0.left, g0.top, g0.width, g0.height].map(Math.round) + " vs the face " + [pr.left, pr.top, pr.width, pr.height].map(Math.round) : "nothing flew");
  t("…carrying its portrait on the book", ghost() && ghost().querySelector(".book .ghost-face") && flight && flight.dir === "in");
  await wait(1000);
  const rb = document.querySelector("#sheet .rbook");
  t("…and lands as the reader's book, the portrait gone", n() === 0 && flight === null && rb.style.opacity === "", n() + " in the air, reader book \"" + rb.style.opacity + "\"");
  closeReader(); await wait(60);
  t("closing sends the book home to its face", n() === 1 && flight && flight.dir === "out" && pic.style.opacity === "0", n() + " in the air, heading " + (flight && flight.dir));
  await wait(900);
  t("…and the face is back on the wall when it lands", n() === 0 && pic.style.opacity === "", n() + " in the air, face \"" + pic.style.opacity + "\"");
  face.click(); for (let i = 0; i < 60 && !ghost(); i++) await wait(5); await wait(200);
  closeReader(); await wait(60);
  t("closing mid-flight turns the same book back into the face: one in the air", n() === 1 && flight && flight.dir === "out", n() + " in the air");
  await wait(1000);
  t("…and it lands on the face", n() === 0 && pic.style.opacity === "" && current === null, n() + " in the air, face \"" + pic.style.opacity + "\"");
}), 600));
</script>`;

/* The wall has weight (2026-11-26). Until then a swipe and a drift across the faces did the
   same thing. A fast hand now sets the faces it passes swinging on a spring; a slow one does not;
   and the spring's frame loop must end when they settle, or the wall becomes a second thing
   moving at rest (motion rule 4). This drives the pointer across one row at both speeds and
   counts the spring's frames after it has gone still. */
const WEIGHT = String.raw`
<script>
addEventListener("load", () => setTimeout(() => __run(async (t, wait) => {
  go("home", false); await wait(300);
  let frames = 0; const raf = window.requestAnimationFrame;
  window.requestAnimationFrame = cb => { if (cb && cb.name === "step") frames++; return raf(cb); };
  const lits = [...document.querySelectorAll(".wall .wface .lit")], f0 = lits[0];
  f0.scrollIntoView({ block: "center" }); await wait(100);
  const r0 = f0.getBoundingClientRect(), y = r0.top + r0.height / 2;
  const sweep = async (ms, dist) => { const n = Math.max(8, Math.round(ms / 16));
    for (let i = 0; i <= n; i++) { const x = r0.left + 20 + dist * i / n, el = document.elementFromPoint(x, y) || document.body;
      el.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, bubbles: true })); await wait(ms / n); } };
  const angles = () => lits.map(e => parseFloat(e.style.rotate) || 0);
  await sweep(120, 600);
  let lo = 0, hi = 0;
  for (let i = 0; i < 90; i++) { for (const a of angles()) { lo = Math.min(lo, a); hi = Math.max(hi, a); } await wait(16); }
  const swung = Math.max(-lo, hi);
  t("a fast hand sets the faces it passes swinging, the way it went", lo < -1, "swung " + lo.toFixed(2) + "° to " + hi.toFixed(2) + "°");
  t("…they swing back past rest before they settle", hi > .1, "overshoot " + hi.toFixed(2) + "°");
  t("…never as far as the 6° the face under the hand leans", swung < 6, swung.toFixed(2) + "°");
  const atRest = frames; await wait(600);
  t("…and settle within 1.5s, the spring's frame loop ended", angles().every(a => a === 0) && frames === atRest,
    angles().filter(a => a).length + " still swinging, " + (frames - atRest) + " frames asked for after settling");
  await sweep(2000, 600);
  await wait(50);
  const slow = Math.max(...angles().map(Math.abs));
  t("a slow hand sets nothing swinging", slow < .2, slow.toFixed(2) + "°");
}), 600));
</script>`;

/* A life opens where the reader is. A face pressed 1,147px down the front door used to switch
   to the Lives wing first, fly a book in from 3,400px below the screen, and close onto the top
   of the Lives wing: the reader lost the page they were on. */
const WHERE = String.raw`
<script>
addEventListener("load", () => setTimeout(() => __run(async (t, wait) => {
  __clock();   // the harness times the flights: see HARNESS
  await loadLibrary(); go("home", false); await wait(300);
  const face = document.querySelectorAll("a.wface")[40], id = face.dataset.open.split(":")[1];
  face.scrollIntoView({ block: "center" }); await wait(200);
  const y = scrollY;
  face.click();
  for (let i = 0; i < 40 && current !== id; i++) await wait(50);
  t("a face opens its life over the front door, not over the Lives wing", current === id && wing === "home", "reader: " + current + ", behind it: " + wing);
  closeReader(); await wait(900);
  t("closing it returns the reader to the same place on the front door", wing === "home" && Math.abs(scrollY - y) < 2 && location.hash === "", "on " + wing + " at " + Math.round(scrollY) + "px (was " + Math.round(y) + "), address ends \"" + location.hash + "\"");
  // on the Lives wing, a book far down the shelf opened from the top of the page (search, Read next)
  go("lives", false); scrollTo(0, 0); await wait(300);
  const far = [...document.querySelectorAll("#livesShelf .slot")].pop();
  openReader("lives", far.dataset.id); await wait(150);
  t("a book off the screen does not fly in from off the page", far.getBoundingClientRect().top > innerHeight && !document.querySelector("#flip .ghostwrap"), "book at " + Math.round(far.getBoundingClientRect().top) + "px, " + document.querySelectorAll("#flip .ghostwrap").length + " in the air");
  closeReader(false); await wait(900);
}), 600));
</script>`;

/* A press answers at once. Not one of the front door's 183 links reacted to a finger: a phone
   has no hover, and the first open waits for the entries' text (672 KB in October 2026) with
   nothing to show the tap was heard. Each kind of entry link gives under a press, and a first
   open holds that look until the reader is up. */
const PRESS = String.raw`
<script>
addEventListener("load", () => setTimeout(() => __run(async (t, wait) => {
  const sel = [], walk = rs => { for (const r of rs) { if (r.cssRules && !r.selectorText) walk(r.cssRules); else if (r.selectorText) sel.push(r.selectorText); } };
  for (const s of document.styleSheets) try { walk(s.cssRules); } catch (e) {}
  const kinds = ["a.wface", "a.cap-plate", "a.slot"], silent = kinds.filter(k => !sel.some(x => x.split(",").some(p => p.includes(k + ":active"))));
  t("every kind of entry link answers a press: a face, the Captain's plate, a book", !silent.length, "no :active rule for " + silent.join(", "));
  const face = document.querySelector("a.wface");
  t("the entries' text is not here before the first open", !libLoaded);
  face.click();
  t("a first open shows the press until the text is here", face.getAttribute("aria-busy") === "true", "aria-busy: " + face.getAttribute("aria-busy"));
  for (let i = 0; i < 100 && !current; i++) await wait(50);
  await wait(50);
  t("…and lets it go once the reader is open", current && !face.hasAttribute("aria-busy"), "reader: " + current + ", aria-busy: " + face.getAttribute("aria-busy"));
  closeReader(false); await wait(700);
}), 600));
</script>`;

/* A book in the air can be called back. Closing the reader while the book was still flying in
   once left it flying on to a reader that had gone, and sent a second book home from where the
   first would have landed: two books on screen. One book, turned round where it is. */
const FLIGHT = String.raw`
<script>
addEventListener("load", () => setTimeout(() => __run(async (t, wait) => {
  __clock();   // the harness times the flights: see HARNESS
  await loadLibrary(); go("lives", false); await wait(400);
  const slot = document.querySelector("#livesShelf .slot"), id = slot.dataset.id, book = slot.querySelector(".book");
  slot.scrollIntoView({ block: "center" }); await wait(200);
  const ghosts = () => document.querySelectorAll("#flip .ghostwrap").length;
  openReader("lives", id, { src: slot }); await wait(250);
  t("opening a life sends its book flying to the reader", ghosts() === 1 && flight && flight.dir === "in", ghosts() + " in the air");
  closeReader(); await wait(60);
  t("closing mid-flight turns the same book round: one book in the air, not two", ghosts() === 1 && flight && flight.dir === "out", ghosts() + " in the air, heading " + (flight && flight.dir));
  await wait(1000);
  t("…and it lands home, leaving the shelf's own book showing", ghosts() === 0 && flight === null && book.style.opacity === "", ghosts() + " still in the air, shelf book opacity \"" + book.style.opacity + "\"");
  openReader("lives", id, { src: slot }); await wait(1000);
  closeReader(); await wait(150);
  openReader("lives", id, { src: slot }); await wait(60);
  t("reopening while it flies home turns it back to the reader", ghosts() === 1 && flight && flight.dir === "in", ghosts() + " in the air, heading " + (flight && flight.dir));
  await wait(1000);
  const rb = document.querySelector("#sheet .rbook");
  t("…and the reader's book is showing once it lands", ghosts() === 0 && rb && rb.style.opacity === "" && book.style.opacity === "", ghosts() + " in the air, reader book \"" + (rb && rb.style.opacity) + "\", shelf book \"" + book.style.opacity + "\"");
  closeReader(false); await wait(900);
}), 600));
</script>`;

/* The front door, at a desk and on a phone. */
const FRONT = String.raw`
<script>
addEventListener("load", () => setTimeout(() => __run(async (t, wait) => {
  scrollTo(0, 0); await wait(200);
  const size = innerWidth + "×" + innerHeight;
  // the phone run starts from a stored dusk: the switch is drawn after the theme is applied, and
  // it once came up "off" in a house that was already dark
  const waapi = () => document.getAnimations().filter(a => a.constructor.name === "Animation").length;
  if (localStorage.getItem("cp-theme") === "dark") {
    t("a stored dusk opens at dusk, with the switch pressed", document.body.classList.contains("dusk") && document.getElementById("themeBtn").getAttribute("aria-pressed") === "true",
      "dusk: " + document.body.classList.contains("dusk") + ", pressed: " + document.getElementById("themeBtn").getAttribute("aria-pressed"));
    // the lamps are lit by a hand: a page that opens at dusk plays no wave
    t("a stored dusk opens already lit, with no wave of lamps", waapi() === 0, waapi() + " animations running on load");
  }
  // pressing Dusk lights the lamps on screen in one wave out from the switch, and it is over in 1.2s
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    // timed by each animation's own end, not the clock: this headless page draws frames when it can
    const ends = () => document.getAnimations().filter(a => a.constructor.name === "Animation").map(a => a.effect.getComputedTiming().endTime);
    toggleTheme(); await wait(30); const lit = ends();
    toggleTheme(); await wait(30); const out = ends(); const longest = Math.max(...lit, ...out);
    t("pressing Dusk lights the house in one wave, and puts it out the same way, each over in 1.2s (" + size + ")", lit.length > 0 && out.length > 0 && longest <= 1200,
      lit.length + " lamps lit, " + out.length + " put out, the last ends at " + Math.round(longest) + "ms");
    for (const a of document.getAnimations()) if (a.constructor.name === "Animation") a.finish();
  }
  // everyone opens on paper: the colophon says the reading wings are set on paper, and a dark device once overruled it
  if (localStorage.getItem("cp-theme") === null)
    t("a dark-mode device with no stored choice opens on paper", !document.body.classList.contains("dusk") && document.getElementById("themeBtn").getAttribute("aria-pressed") === "false", "dusk: " + document.body.classList.contains("dusk"));
  // the Captain of the day sits straight under the headline, by the editor's choice (2026-10-19),
  // and its face is on the first screen; the shelf of faces follows it
  const cap = document.querySelector(".front #bridge .captain"), cr = cap && cap.getBoundingClientRect();
  t("the first screen holds the headline and the Captain of the day (" + size + ")", cr && cr.top < innerHeight - 120, cr ? "the Captain starts at " + Math.round(cr.top) + "px of " + innerHeight : "no Captain under the headline");
  // the Atlas is the next room down after the faces and the key, before the Log and the colophon
  const order = [".front-top", "#bridge", "#frontShelf", "#key", "#bAtlas", ".band.colo"].map(q => document.querySelector(q));
  t("headline, Captain, faces, key, then the Atlas (" + size + ")", order.every(Boolean) && order.every((e, i) => !i || order[i - 1].compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING),
    order.map((e, i) => (e ? "" : "missing ") + ["headline", "Captain", "faces", "key", "Atlas", "colophon"][i]).join(" → "));
  t("nothing on the front door leads to a retired title", !document.querySelector('.wing.on a[href^="t/"], .wing.on a[href="#press"], #nav a[href="#press"], footer a[href="#press"]'),
    [...document.querySelectorAll('a[href^="t/"], a[href="#press"]')].map(a => a.getAttribute("href")).slice(0, 4).join(", "));
  t("no sideways scroll (" + size + ")", document.documentElement.scrollWidth <= innerWidth, document.documentElement.scrollWidth + "px wide");
  // the footer's links were 20px and the phone nav 40px, and nothing measured them
  const minH = innerWidth < 600 ? 44 : 24, small = [document.querySelector("header"), document.querySelector(".wing.on"), document.querySelector("footer")].flatMap(__targets);
  t("every target on the front door is " + minH + "px tall (" + size + ")", !small.length, small.slice(0, 6).join(" · "));
  // Dusk is a switch, not a room: underlined when on, it read as a second place the reader was "in"
  const tb = document.getElementById("themeBtn"), lit = document.body.classList.contains("dusk");
  if (!lit) toggleTheme(); await wait(100);
  t("the Dusk switch, when on, is lit, not underlined like the current wing", getComputedStyle(tb).textDecorationLine === "none" && getComputedStyle(tb, "::before").backgroundColor !== "rgba(0, 0, 0, 0)",
    "underline: " + getComputedStyle(tb).textDecorationLine + ", lamp: " + getComputedStyle(tb, "::before").backgroundColor);
  if (!lit) toggleTheme(); await wait(100);
  t("the top of the first screen has no buttons: the shelf is the one thing to do", !document.querySelector(".front-top button, .front-top a"),
    [...document.querySelectorAll(".front-top button, .front-top a")].map(e => e.textContent.trim()).join(", "));
  const lum = c => c.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  // dusk, measured: portraits sit in a dim mount, the Atlas stays a different room, and the
  // switch says what it is
  applyTheme(true); await wait(300);
  const wallC = getComputedStyle(document.body).backgroundColor;
  const lab = c => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
    const f = x => x > .008856 ? Math.cbrt(x) : 7.787 * x + 16 / 116, X = f((r * .4124 + g * .3576 + b * .1805) / .95047), Y = f(r * .2126 + g * .7152 + b * .0722), Z = f((r * .0193 + g * .1192 + b * .9505) / 1.08883);
    return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)]; };
  const dE = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
  // the books now stand on the Lives shelf alone: each keeps a lit edge on the dusk wall
  go("lives", false); await wait(400);
  const sunk = [...document.querySelectorAll("#livesShelf .book .cover")].filter(c => { const st = getComputedStyle(c); return parseFloat(st.outlineWidth) < 1 || st.outlineStyle === "none" || ratio(st.outlineColor, wallC) < 3; });
  t("at dusk every book on the Lives shelf has a lit edge at 3:1 on the wall", !sunk.length, sunk.length + " books sink into the wall");
  go("home", false); await wait(300);
  const mounts = [...document.querySelectorAll(".wall .fp-img")].map(m => ratio(getComputedStyle(m).backgroundColor, wallC)), glare = mounts.filter(v => v > 2);
  t("at dusk the portraits sit in a dim mount, not glaring paper", mounts.length && !glare.length, glare.length + " mounts over 2:1, brightest " + Math.max(...mounts).toFixed(2));
  const sea = dE(getComputedStyle(document.querySelector(".band.night")).backgroundColor, wallC);
  t("at dusk the Atlas is still its own room", sea >= 10, "ΔE " + sea.toFixed(1) + " from the wall");
  const sw = document.getElementById("themeBtn");
  t("the switch is named Dusk and says whether it is on", sw.textContent.trim() === "Dusk" && sw.getAttribute("aria-pressed") === "true", sw.textContent + " / " + sw.getAttribute("aria-pressed"));
  applyTheme(false); await wait(300);
  t("…and off by day", sw.getAttribute("aria-pressed") === "false");
  // search, typed as a reader types: a straight apostrophe must find a curled one
  await loadLibrary(); SIX = null;
  const src = LIVES.find(e => /\w’\w/.test(e.lede || "")), word = src && src.lede.match(/[A-Za-z]+’[A-Za-z]+/)[0];
  openSearch(); await wait(200); runSearch(word.replace("’", "'"));
  const found = [...document.querySelectorAll("#sresults .sres b")].map(x => x.textContent);
  closeSearch();
  t("search finds “" + word + "” typed with a straight apostrophe", found.includes(src.n), found.slice(0, 4).join(", ") || "nothing");
  const tally = document.getElementById("tally"), nums = (tally.textContent.match(/\d+/g) || []);
  t("the front door's one count is the corrections, and it opens them", nums.length === 1 && +nums[0] === CORRECTIONS.length && tally.querySelector("a[href='#corrections']"), tally.textContent.trim());
  // What this is: a first visitor met three nav words with no gloss, and on a phone nothing said whose
  // library it was. The key under the shelf names each part in one plain line and opens it.
  const key = document.getElementById("key"), keyRows = key ? [...key.querySelectorAll("li a")] : [];
  const keyHas = h => keyRows.some(a => a.getAttribute("href") === h && a.querySelector("b") && (a.querySelector("span")?.textContent.trim().length || 0) > 20);
  t("the front door says what this is, and names each part in a line that opens it", key && /working library/i.test(key.querySelector(".key-h")?.textContent || "") && ["#lives", "#atlas", "#corrections"].every(keyHas),
    keyRows.map(a => a.getAttribute("href")).join(", ") || "no key on the front door");
  // The reader's own tally rides in the key's Lives line, counted from cp-read: finished, partway,
  // and nothing at all for a first visitor, so the door's one public count stays the corrections.
  const seedRead = m => { localStorage.setItem("cp-read", JSON.stringify(m)); dispatchEvent(new StorageEvent("storage", { key: "cp-read" })); markRead(); return document.getElementById("keyYou")?.textContent.trim() || ""; };
  const hadRead = localStorage.getItem("cp-read"), L = i => "l/" + LIVES[i].id;
  const youSome = seedRead({ [L(0)]: { p: 1, d: 1, t: 1 }, [L(1)]: { p: 1, d: 1, t: 1 }, [L(2)]: { p: .4, d: 0, t: 1 }, "t/retired": { p: 1, d: 1, t: 1 } });
  const youNone = seedRead({});
  if (hadRead === null) localStorage.removeItem("cp-read"); else localStorage.setItem("cp-read", hadRead);
  dispatchEvent(new StorageEvent("storage", { key: "cp-read" })); markRead();
  t("the key counts what this reader has finished and started, lives only", youSome === "You have finished 2 of them, and are partway through 1.", youSome || "no tally");
  t("…and says nothing to a first visitor", youNone === "", youNone);
  t("…and it sits under the shelf, not above it", key && document.getElementById("frontShelf").compareDocumentPosition(key) & Node.DOCUMENT_POSITION_FOLLOWING);
  const faces = [...document.querySelectorAll(".wall a.wface")];
  t("every face on the front door links its own page", faces.length === LIVES.length && faces.every((a, i) => a.getAttribute("href") === "l/" + LIVES[i].id + "/"), faces.length + " links for " + LIVES.length + " lives");
  // the names under the faces: 128 of them at 13px were most of the text on the front door,
  // and the hardest to read (2026-10-24). They are set at --fs-2 or larger.
  const tinyNames = faces.map(a => a.querySelector(".fn")).filter(n => n && parseFloat(getComputedStyle(n).fontSize) < 15);
  t("the names under the faces are 15px or larger (" + size + ")", faces.length && !tinyNames.length,
    tinyNames.length + " names under 15px, e.g. " + tinyNames.slice(0, 3).map(n => n.firstChild.textContent + " at " + getComputedStyle(n).fontSize).join(", ") + " — set .wface .fn at var(--fs-2) or larger in theme/press.css");
  t("nothing on the page opens an entry from a button", !document.querySelector('button[onclick*="openReader"],button[onclick*="openLife"]'));
  let left = null; addEventListener("click", e => { left = !e.defaultPrevented; e.preventDefault(); }, { once: true });
  faces[1].dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true })); await wait(200);
  t("a Cmd-click on a face is left to the browser", left === true && current === null, "prevented: " + !left + ", reader: " + current);
  const here = location.pathname;
  await loadLibrary();
  faces[1].click(); await wait(1600);
  t("a plain click on a face opens the reader in place", current === LIVES[1].id && location.pathname === here, "reader: " + current + ", at " + location.href);
  // reading comes first: the entry's opening lines start on the first screen, at a desk and on a phone
  const lede = document.querySelector("#sheet .rbody .lede"), lt = lede && Math.round(lede.getBoundingClientRect().top);
  t("the reader's first lines are on the first screen (" + size + ")", lede && lt < innerHeight * .6, "the lede starts at " + lt + "px of " + innerHeight);
  const rd = document.getElementById("reader"), pw = [...document.querySelectorAll("#sheet .rbody .copy p")].map(p => p.getBoundingClientRect().width);
  t("the reader never scrolls sideways, and its prose runs the full width (" + size + ")", (rd.scrollWidth <= rd.clientWidth || getComputedStyle(rd).overflowX === "hidden") && Math.min(...pw) >= Math.min(rd.clientWidth - 60, 480),
    "scrolls " + rd.scrollWidth + " in " + rd.clientWidth + ", narrowest paragraph " + Math.round(Math.min(...pw)) + "px");
  // the reader on a phone had a 19px "Share this line" and a 30px way back
  const rSmall = __targets(document.getElementById("reader"));
  t("every target in the reader opened from the front door is " + minH + "px tall (" + size + ")", !rSmall.length, rSmall.slice(0, 6).join(" · "));
  closeReader(); await wait(900);
  document.querySelectorAll("#flip .ghostwrap").forEach(g => g.remove());
  const keep = document.querySelector(".cap-keep");
  if (keep) {
    const name = document.getElementById("capN").textContent.trim(), by = keep.querySelector(".cap-by");
    t("the Captain's keep line is credited to the Press, on the life", by && by.textContent === "— The Commodore Press, on " + name, by ? by.textContent : "no credit under it");
    t("…and set in roman, not as a quotation beside the face", getComputedStyle(keep.querySelector("p")).fontStyle !== "italic");
  }
  const lives = [...document.querySelectorAll(".fd-lesson .fl-life")];
  t("the Atlas lesson on the front door stands beside a Life from the shelf", lives.length > 0 && lives.every(a => /^l\/[^/]+\/$/.test(a.getAttribute("href"))), lives.length + " Lives");
  t("…and the Life's line is set in roman", lives.every(a => getComputedStyle(a.querySelector(".fl-txt")).fontStyle !== "italic"));
  // the engine writes prose too (press.js, atlas.js): read every wing as a reader sees it
  const straight = [];
  for (const w of ["home", "lives", "atlas", "colophon"]) {
    go(w, false); await wait(500);
    const txt = document.querySelector(".wing.on").innerText, i = txt.search(/['"]/);
    if (i >= 0) straight.push(w + ": …" + txt.slice(Math.max(0, i - 30), i + 30).replace(/\s+/g, " ") + "…");
  }
  // one name per room: the nav said "The Atlas" and the room "What They Taught Me", "Lives" and "Lives That Withstood Time"
  const misnamed = [];
  for (const b of document.querySelectorAll("#nav .navbtn[data-w]")) {
    go(b.dataset.w, false); await wait(300);
    const h = document.querySelector(".wing.on .wing-head h2");
    if (!h || h.textContent.trim() !== b.textContent.trim()) misnamed.push(b.textContent.trim() + " → " + (h ? h.textContent.trim() : "no heading"));
  }
  t("every room is headed with its name in the nav", !misnamed.length, misnamed.join(" · "));
  go("home", false); await wait(300);
  t("no straight quote on any wing, as rendered", !straight.length, straight.join(" · "));
  // mono is for data: a year, a date, a count — or a source line. Words set in it (a label, a
  // button, a field name) broke the type rule for weeks, because the check only read capitals
  await loadLibrary();
  const worded = new Set(), scan = (root, where) => root && root.querySelectorAll("*").forEach(e => {
    if (!e.offsetParent || e.closest("svg, .facts")) return;
    const tx = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
    if (tx.length < 2 || !getComputedStyle(e).fontFamily.includes("Plex")) return;
    // a digit made a line count as data, so "4 people said this, in my notes" passed in mono: three
    // words or more is a sentence whatever else it holds (source lines live in .facts, skipped above)
    if (!/\d/.test(tx) || (tx.match(/[A-Za-z’']{2,}/g) || []).length >= 3 || (/[A-Z]{4,}/.test(tx) && tx === tx.toUpperCase())) worded.add(where + ": " + tx.slice(0, 32));
  });
  for (const w of ["home", "lives", "atlas", "colophon"]) { go(w, false); await wait(500); scan(document.querySelector(".wing.on"), w); }
  // the Atlas on a phone: zoom and constellation arrows at 30–34px, its text links at 27
  go("atlas", false); await wait(900);
  const aSmall = __targets(document.querySelector(".wing.on"));
  t("every target on the Atlas is " + minH + "px tall (" + size + ")", !aSmall.length, aSmall.slice(0, 6).join(" · "));
  go("colophon", false); await wait(700);
  const cSmall = __targets(document.querySelector(".wing.on"));
  t("every target in the colophon is " + minH + "px tall (" + size + ")", !cSmall.length, cSmall.slice(0, 6).join(" · "));
  atlasRoute("hard"); await wait(900); scan(document.getElementById("isleCard"), "island card");
  go("home", false); await wait(300);
  openReader("lives", LIVES.find(l => l.bio).id); await wait(1000); scan(document.getElementById("sheet"), "reader");
  // the head once said the place twice: "The famous · United States", then "Politics & Leadership · United States"
  { const L = LIVES.find(l => l.bio), sh = document.getElementById("sheet"), lede = sh.querySelector(".rbody .lede");
    const head = lede ? sh.innerText.split(lede.innerText)[0] : sh.innerText, n = head.split(L.place).length - 1;
    t("a life's reader names its place once, above the lede", n === 1, n + "× \"" + L.place + "\"");
  }
  const lSmall = __targets(document.getElementById("reader"));
  t("every target in a life's reader is " + minH + "px tall (" + size + ")", !lSmall.length, lSmall.slice(0, 6).join(" · "));
  closeReader(false); await wait(700);
  t("mono carries data only: no words, no capitals", !worded.size, [...worded].slice(0, 5).join(" · "));
}), 600));
</script>`;

/* A life finished is stamped. Finishing a life once changed nothing a reader could see: "Read ✓"
   appeared the instant the reader closed, under a book still in the air. Now the mark is held
   until the book is home, then pressed into that one book, once, and the key's tally ticks over;
   on a reload, for a life already finished, or for a reader who asked for less motion, nothing is
   pressed and the mark is simply there. mode: "finish", "reload" (a finished life in memory) or
   "reduce" (the page told the reader asked for less motion). */
const STAMP = mode => String.raw`
<script>
addEventListener("load", () => setTimeout(() => __run(async (t, wait) => {
  __clock();   // the harness times the flights: see HARNESS
  await loadLibrary(); go("lives", false); await wait(400);
  const slot = document.querySelectorAll("#livesShelf .slot")[1], id = slot.dataset.id;
  if (${JSON.stringify(mode)} === "reload") {
    await wait(1500);
    t("a reload stamps nothing: a life finished before is simply marked", __stamps.length === 0 && slot.classList.contains("read"), __stamps.length + " stamps, marked: " + slot.classList.contains("read"));
    return;
  }
  slot.scrollIntoView({ block: "center" }); await wait(200);
  openReader("lives", id, { src: slot }); await wait(1000);
  const reader = document.getElementById("reader");
  reader.scrollTop = reader.scrollHeight; reader.dispatchEvent(new Event("scroll")); await wait(400);
  t("reading to the end finishes the life", Reading.memory.done("l/" + id));
  closeReader(); await wait(60);
  if (${JSON.stringify(mode)} === "reduce") {
    await wait(1000);
    t("for a reader who asked for less motion, the mark is simply there: nothing is pressed", __stamps.length === 0 && slot.classList.contains("read"), __stamps.length + " stamps, marked: " + slot.classList.contains("read"));
    return;
  }
  t("while the book flies home, its mark and the tally wait", flight && flight.dir === "out" && !slot.classList.contains("read") && __stamps.length === 0 && !/finished/.test(document.getElementById("keyYou").textContent),
    "in the air: " + !!flight + ", marked: " + slot.classList.contains("read") + ", " + __stamps.length + " stamps, tally \"" + document.getElementById("keyYou").textContent.trim() + "\"");
  await wait(1000);
  t("once it is home, the mark is pressed into that one book, once", flight === null && __stamps.length === 1 && __stamps[0] === slot && slot.classList.contains("read"),
    __stamps.length + " stamps" + (__stamps[0] ? " on " + (__stamps[0].dataset.id || __stamps[0].className) : "") + ", marked: " + slot.classList.contains("read"));
  t("…and the key's tally ticks over", document.getElementById("keyYou").textContent.trim() === "You have finished 1 of them.", document.getElementById("keyYou").textContent.trim());
  openReader("lives", id, { src: slot }); await wait(1000);
  closeReader(); await wait(1200);
  t("closing a life already finished stamps nothing", __stamps.length === 1, __stamps.length + " stamps");
}), 600));
</script>`;
// counts every stamp the page presses, from before the engine runs; and starts each run with an empty memory
const STAMP_HEAD = (seed, reduce) => `<script>try{localStorage.setItem("cp-read",JSON.stringify(${seed}));localStorage.removeItem("cp-theme")}catch(e){}
window.__stamps=[];const __owner=new WeakMap(),__cl=Object.getOwnPropertyDescriptor(Element.prototype,"classList"),__add=DOMTokenList.prototype.add;
Object.defineProperty(Element.prototype,"classList",{configurable:true,get(){const l=__cl.get.call(this);__owner.set(l,this);return l}});
DOMTokenList.prototype.add=function(...c){if(c.includes("stamp")&&!this.contains("stamp"))__stamps.push(__owner.get(this)||null);return __add.apply(this,c)};
${reduce ? `const __mm=matchMedia.bind(window);window.matchMedia=q=>/prefers-reduced-motion: ?reduce/.test(q)?{matches:true,media:q,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}}:__mm(q);` : ""}
</script>`;

/* One reading time per Life, in the library. `want` is each Life's minutes as its own page prints
   them; the shelf, search and the Captain of the day must print the same, in mono, natural case. */
const MINUTES = want => String.raw`
<script>
addEventListener("load", () => setTimeout(() => __run(async (t, wait) => {
  const want = ${JSON.stringify(want)}, n = Object.keys(want).length;
  const read = el => el ? [+el.dataset.mins, +(el.textContent.match(/^(\d+) min$/) || [])[1]] : [NaN, NaN];
  const agree = (id, el) => { const [d, txt] = read(el); return d === want[id] && txt === want[id]; };
  const cap = captainOfTheDay(), cm = document.querySelector(".front #bridge .captain .sp-n .mins");
  t("the Captain of the day prints its life's own minutes", cap && agree(cap.id, cm), cap ? cap.id + ": " + (cm ? cm.textContent : "none") + ", its page " + want[cap.id] : "no Captain");
  go("lives", false); await wait(400);
  const off = [];
  for (const s of document.querySelectorAll("#livesShelf .slot")) if (!agree(s.dataset.id, s.querySelector(".meta .mins"))) off.push(s.dataset.id + " " + read(s.querySelector(".meta .mins"))[1] + " vs " + want[s.dataset.id]);
  const slots = document.querySelectorAll("#livesShelf .slot").length;
  t("the Lives shelf prints every Life's own minutes (" + slots + " of " + n + ")", slots === n && !off.length, off.slice(0, 4).join(" · "));
  openSearch(); await wait(60);
  const soff = [];
  for (const b of LIVES) {
    runSearch(b.n); const i = sHits.findIndex(e => e.w === "Lives" && e.t === b.n), btn = document.querySelectorAll("#sresults .sres")[i];
    if (!btn || !agree(b.id, btn.querySelector(".mins"))) soff.push(b.id + " " + (btn ? read(btn.querySelector(".mins"))[1] : "no hit") + " vs " + want[b.id]);
  }
  t("search prints every Life's own minutes on its hit (" + LIVES.length + ")", LIVES.length === n && !soff.length, soff.slice(0, 4).join(" · "));
  runSearch(PEOPLE[0].name);
  const person = [...document.querySelectorAll("#sresults .sres")].find(e => e.querySelector(".w").textContent === "The Atlas");
  t("a hit with nothing to read (an Atlas note) prints no minutes", person && !person.querySelector(".mins"), person ? person.textContent : "no Atlas hit");
  runSearch(LIVES[0].n);
  const all = [...document.querySelectorAll(".mins")].filter(e => e.offsetParent), cs = all.map(e => getComputedStyle(e));
  t("a reading time is set in Plex Mono, in its own case (" + all.length + " shown)", all.length > 2 && cs.every(c => c.fontFamily.includes("Plex") && c.textTransform === "none"), cs.map(c => c.fontFamily.slice(0, 14) + " " + c.textTransform).slice(0, 3).join(" · "));
  closeSearch();
}), 600));
</script>`;

/* `frame` is [width, height]: the page runs in an iframe of exactly that size. Headless Chrome
   will not make a window narrower than 500px, and its window size is not its viewport, so a
   phone is measured the way a phone sees it only from inside a frame. */
function drive(page, script, frame, head = "") {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cp-test-"));
  let src = path.join(tmp, "page.html");
  fs.writeFileSync(src, page.replace("<head>", "<head>" + head).replace("</body>", HARNESS + script + "</body>"));
  if (frame) {
    const outer = path.join(tmp, "frame.html");
    fs.writeFileSync(outer, `<!doctype html><body style="margin:0"><iframe src="page.html" width="${frame[0]}" height="${frame[1]}" style="border:0;display:block"></iframe>
<script>addEventListener("message", e => { if (!e.data || !e.data.__results) return; const o = document.createElement("script");
o.type = "application/json"; o.id = "__results"; o.textContent = JSON.stringify(e.data.__results).replace(/</g, "\\u003c"); document.body.appendChild(o); });</script></body>`);
    src = outer;
  }
  // the entries' bodies ship beside the page (build/build.mjs); the reader fetches them from there
  for (const f of fs.readdirSync(dist()).filter(f => /^library\.[0-9a-f]+\.js$/.test(f))) fs.copyFileSync(dist(f), path.join(tmp, f));
  // and the typefaces, which the page now asks for from fonts/ beside it: without them every
  // measurement here (spine titles, the first screen, targets) would be taken in a fallback face
  if (fs.existsSync(dist("fonts"))) fs.cpSync(dist("fonts"), path.join(tmp, "fonts"), { recursive: true });
  let dom = "";
  try {
    dom = execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--no-sandbox", `--window-size=${frame ? `${frame[0] + 40},${frame[1] + 160}` : "1280,900"}`,
      "--virtual-time-budget=20000", "--dump-dom", `file://${src}`],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20, timeout: 120000 });
  } catch (e) { /* reported below */ }
  fs.rmSync(tmp, { recursive: true, force: true });
  const m = dom.match(/<script type="application\/json" id="__results">([^]*?)<\/script>/);
  return m ? JSON.parse(m[1]) : [{ n: "the page ran its tests", ok: false,
    d: "no results came back from Chrome — usually the page navigated away mid-test (an Esc that leaves the site does exactly this), or a script threw before the tests began" }];
}

/* What the entry page says, so the library can be held to it. */
function entryFacts(k, id) {
  const html = fs.readFileSync(dist(k, id, "index.html"), "utf8");
  const conf = JSON.parse(html.match(/Reading\.page\((\{.*?\})\)<\/script>/s)[1]);
  const next = html.match(/<span class="rs-nt">([^<]*)<\/span>/)[1];
  const strip = s => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").trim();
  return { url: conf.url, mins: conf.mins, next: strip(next), credit: `The Commodore Press, on ${conf.title}` };
}

if (!CHROME) {
  console.log(`\n  ${y}No Chrome or Chromium found — the browser tests were skipped. Set CHROME=/path.${x}`);
} else {
  // the front door, at a desk and on a phone: the two first screens a new reader meets
  for (const size of [[1440, 900], [375, 812]])
    report(`Front door · ${size.join("×")}`, drive(fs.readFileSync(dist("index.html"), "utf8"), FRONT, size,
      size[0] < 600 ? `<script>try{localStorage.setItem("cp-theme","dark")}catch(e){}</script>`
        // the desk run is a dark-mode device with no stored choice: it must still open on paper
        : `<script>try{localStorage.removeItem("cp-theme")}catch(e){}var __mm=matchMedia.bind(window);window.matchMedia=function(q){return /prefers-color-scheme: ?dark/.test(q)?{matches:true,media:q,addEventListener:function(){},removeEventListener:function(){},addListener:function(){},removeListener:function(){}}:__mm(q)}</script>`));
  // headless Chrome answers (hover:hover) false, so the field would never run: this frame says it has a mouse
  report("The wall has weight", drive(fs.readFileSync(dist("index.html"), "utf8"), WEIGHT, null,
    `<script>var __hm=matchMedia.bind(window);window.matchMedia=function(q){return /^\\(hover: ?hover\\)$/.test(q)?{matches:true,media:q,addEventListener:function(){},removeEventListener:function(){},addListener:function(){},removeListener:function(){}}:__hm(q)}</script>`));
  report("One reading time per Life", drive(fs.readFileSync(dist("index.html"), "utf8"), MINUTES(PAGE_MINS), null));
  report("A face becomes its book", drive(fs.readFileSync(dist("index.html"), "utf8"), FACEFLIGHT, null));
  report("A life opens where you are", drive(fs.readFileSync(dist("index.html"), "utf8"), WHERE, null));
  report("A press answers at once", drive(fs.readFileSync(dist("index.html"), "utf8"), PRESS, null));
  report("The book in flight", drive(fs.readFileSync(dist("index.html"), "utf8"), FLIGHT, null, `<script>try{localStorage.removeItem("cp-theme")}catch(e){}</script>`));
  {
    const second = JSON.parse(fs.readFileSync(path.join(ROOT, "content/lives", fs.readdirSync(path.join(ROOT, "content/lives")).filter(f => f.endsWith(".json")).sort()[1]), "utf8")).id;
    const front = fs.readFileSync(dist("index.html"), "utf8");
    report("A life finished is stamped", [
      ...drive(front, STAMP("finish"), null, STAMP_HEAD("{}", false)),
      ...drive(front, STAMP("reload"), null, STAMP_HEAD(JSON.stringify({ ["l/" + second]: { p: 1, d: 1, t: 1 } }), false)),
      ...drive(front, STAMP("reduce"), null, STAMP_HEAD("{}", true))]);
  }
  // a life with a plate and a keep line, and a retired title: the two shapes an entry page comes in.
  // Only the life opens in the library's reader; the Press's titles are read on their own pages.
  for (const [k, kind, id] of [["l", "lives", "charles-darwin"], ["t", "press", "compounding-machines"]]) {
    const f = entryFacts(k, id);
    const seed = `<script>try{localStorage.setItem("cp-read",JSON.stringify({"${k}/${id}":{p:.4,d:0,t:1}}));localStorage.setItem("cp-theme","dark")}catch(e){}</script>`;
    report(`Entry page · ${k}/${id}`, drive(fs.readFileSync(dist(k, id, "index.html"), "utf8"), ENTRY(f.credit), null, seed));
    if (kind === "lives") report(`Library reader · ${k}/${id}`, drive(fs.readFileSync(dist("index.html"), "utf8"), LIBRARY(kind, id, f.credit, f)));
    for (const size of [[1280, 900], [375, 812]])
      report(`Entry page targets · ${k}/${id} · ${size.join("×")}`, drive(fs.readFileSync(dist(k, id, "index.html"), "utf8"), TARGETS("the entry page"), size[0] < 600 ? size : null));
  }
}

console.log(failed ? `\n  ${r}${failed} failed.${x} The reading tools are not what a reader should meet.\n` : `\n  ${g}✓ the reading tools behave${x}\n`);
process.exit(failed ? 1 : 0);
