/* Commodore Press validator — enforces the house rules the site promises publicly.
   Run: npm run check   (exit 1 on any error; warnings never block a build) */
import { lifeStamp, titleStamp } from "./cards.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJSON, unknownKeys } from "./json.mjs";
import { loadLog, logRefs, hasSources } from "../build/log.mjs";
import { PROVIDERS, affiliateOn, affiliateColophon, bookLink, isbn13 } from "../build/affiliate.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const p = (...a) => path.join(ROOT, ...a);

const errors = [], warns = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warns.push(`${where}: ${msg}`);

const load = d => {
  const full = p(d);
  if (!fs.existsSync(full)) return [];
  return fs.readdirSync(full).filter(f => f.endsWith(".json")).sort().map(f => {
    try { return { file: `${d}/${f}`, data: readJSON(path.join(full, f)) }; }
    catch (e) { err(`${d}/${f}`, e.message); return null; }
  }).filter(Boolean);
};
const one = f => { try { return readJSON(p(f)); } catch (e) { err(f, e.message); return null; } };

const books = load("content/books"), adjacent = load("content/adjacent");
const lives = load("content/lives");
const domains = one("content/atlas/domains.json") || [];
const dcolor = one("content/atlas/domain-colors.json") || {};
const principles = one("content/atlas/principles.json") || [];
const people = one("content/atlas/people.json") || [];
const sources = one("content/atlas/sources.json") || [];
const echoes = one("content/atlas/echoes.json") || [];
const corrections = one("content/corrections.json") || [];
const httpOK = one("content/http-allowlist.json") || {};
const plateLic = one("content/plate-licences.json") || {};

/* ---------- field names match schemas/ — the same files that give the editor its hover help ----------
   A misspelt field is valid JSON, and the page silently drops it. Adding a real new field
   means describing it in schemas/ in the same change, which is how the help stays true. */
const schema = n => one(`schemas/${n}.schema.json`);
const titleS = schema("title");
if (titleS) titleS.$others = { "title.schema.json": titleS };
const lifeS = schema("life");
if (lifeS) lifeS.$others = { "title.schema.json": titleS };
const fieldsOf = (s, data, file) => s && unknownKeys(s, data).forEach(({ at, near }) =>
  err(file, `unknown field \`${at}\`${near ? ` — did you mean \`${near}\`?` : ""} The site ignores it, so it would not show.`));
[...books, ...adjacent].forEach(({ file, data }) => fieldsOf(titleS, data, file));
lives.forEach(({ file, data }) => fieldsOf(lifeS, data, file));
fieldsOf(schema("people"), people, "content/atlas/people.json");
fieldsOf(schema("principles"), principles, "content/atlas/principles.json");
fieldsOf(schema("domains"), domains, "content/atlas/domains.json");
fieldsOf(schema("sources"), sources, "content/atlas/sources.json");
fieldsOf(schema("echoes"), echoes, "content/atlas/echoes.json");
/* an echo names people on the chart, at least two of them, or it connects nobody */
echoes.forEach(e => { const who = (e.notes || []).map(n => n.who); who.forEach(w => { if (!people.some(p => p.name === w)) err("content/atlas/echoes.json", `"${e.idea}" names ${w}, who is not in people.json`); }); if (new Set(who).size < 2) err("content/atlas/echoes.json", `"${e.idea}" needs notes on at least two different people`); });
fieldsOf(schema("corrections"), corrections, "content/corrections.json");

/* ---------- ids must be unique and stable: they are the site's permalinks ---------- */
const seen = new Map();
const claim = (id, file) => {
  if (!id) return err(file, "missing `id` — it is the permalink, it must exist");
  if (seen.has(id)) err(file, `duplicate id "${id}" (also in ${seen.get(id)})`);
  seen.set(id, file);
};
[...books, ...adjacent].forEach(({ file, data }) => claim(data.id, file));
lives.forEach(({ file, data }) => claim(data.id, file));

/* ---------- required fields ---------- */
const need = (file, data, keys) => keys.forEach(k => {
  const v = data[k];
  const empty = v == null || v === "" || (Array.isArray(v) && v.length === 0);
  if (empty) err(file, `missing \`${k}\``);
});

for (const { file, data } of [...books, ...adjacent]) {
  need(file, data, ["id", "title", "field", "cover", "claim", "lede", "copy", "keep"]);
  if (Array.isArray(data.copy) && data.copy.length < 2) warn(file, "only one paragraph of copy — thin for a title");
}
for (const { file, data } of lives) {
  need(file, data, ["id", "no", "n", "years", "field", "cover", "lede", "copy", "keep"]);
  if (!data.bio) warn(file, "no `bio` — the reader shows no 'find the book' link without one");
  else if (!data.bio.t || !data.bio.a) err(file, "`bio` needs both `t` (title) and `a` (author)");
}

/* ---------- a life's number is printed, so it is permanent ----------
   Lives are numbered like episodes, № 1 to the newest, in the order they joined the shelf.
   The filename prefix already fixed shelf order, and reordering the files would renumber
   everyone without a word, breaking every "№ 12" a reader had seen or shared. So the number
   is written into the file as `no` and must agree with the prefix: moving a file without
   meaning to renumber now fails here. */
const numbered = new Map();
for (const { file, data } of lives) {
  if (data.no == null) continue;
  const pre = parseInt(path.basename(file).slice(0, path.basename(file).indexOf("-")), 10);
  if (!Number.isInteger(data.no) || data.no < 1) err(file, `\`no\` is ${JSON.stringify(data.no)} — a life's number is a whole number from 1`);
  else if (data.no !== pre) err(file, `\`no\` is ${data.no} but the file is numbered ${pre}. A life's number is printed and permanent: rename the file back, or, if renumbering is truly meant, change both and add a correction`);
  if (numbered.has(data.no)) err(file, `\`no\` ${data.no} is already ${numbered.get(data.no)} — two lives cannot share a number`);
  numbered.set(data.no, file);
}

/* ---------- house rule: `keep` is the one-line takeaway ---------- */
for (const { file, data } of [...books, ...adjacent, ...lives]) {
  const k = data.keep;
  if (typeof k !== "string" || !k) continue;
  if (k.length > 220) warn(file, `\`keep\` is ${k.length} chars — it is meant to be one line`);
  if (/\n/.test(k)) err(file, "`keep` must be a single line");
}

/* ---------- house rule: figures carry named sources, in EVERY wing ----------
   The colophon promises the reader that every figure carries a named source. Until
   2026-09-19 this rule ran on `books` alone, because only Wing I had a `facts` field —
   so the promise was enforced on the titles and merely hoped for on the lives, which
   carry the denser numbers of the two (35.3 per 1,000 words against 23.4). */
for (const { file, data } of [...books, ...adjacent, ...lives]) {
  (data.facts || []).forEach((f, i) => {
    if (!f.b) err(file, `facts[${i}] has a source with no number`);
    if (!f.s) err(file, `facts[${i}] has a number with no source line`);
  });
}

/* ---------- a source line has to name a source ----------
   The check above proves `s` is not empty. It never proved `s` names anything: on
   2026-09-21, 50-odd of the 112 lines in Wing I described their number ("Length of
   Freire's exile after the 1964 coup") and named no document at all, and two of those
   numbers turned out to be wrong (correction 10). The house shape is
   "what it counts: where it was read" — the colon is the seam, and the part after it is
   the document. WARNING FOR NOW, ERROR ONCE WING I IS BACKFILLED; row in
   dashboard/commissions.md. A line that is itself a citation (Patterson's paper, Kaplan
   et al.) passes by being rewritten into the shape, which takes a minute. */
{
  const bare = new Map();
  for (const { file, data } of [...books, ...adjacent, ...lives])
    for (const f of data.facts || []) if (f.s && !/:\s*\S/.test(f.s)) bare.set(file, [...(bare.get(file) || []), f.b]);
  if (bare.size) warn("facts", `${[...bare.values()].flat().length} source line(s) in ${bare.size} entries name no document — ` +
    `write each as "what it counts: where it was read". ${[...bare.keys()].map(f => f.replace(/^content\/\w+\/(\d+-)?/, "").replace(".json", "")).join(", ")}`);
}

/* ---------- a life that states a hard figure needs somewhere to source it ----------
   Years, ages and centuries are excluded: they are carried by `years` and by the entry's
   own chronology, and flagging them would train the reader of this output to ignore it.
   What is caught is the checkable kind — money, percentages, magnitudes, measured
   quantities. Promoted from warning to ERROR on 2026-09-21, when the last of Wing II's
   backlog was sourced or cut (corrections 9 and 11). */
const MAG = "billion|million|thousand|hundred";
const SPELLED = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|"
              + "fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|"
              + "seventy|eighty|ninety";
const HARD_FIGURE = new RegExp([
  `[$£€]\\s?[\\d.,]+(?:\\s*(?:${MAG}))?`,                     // $480 million, $27 billion
  `\\b[\\d.,]+\\s*(?:per cent|percent|%)`,                    // 78 per cent
  `\\b(?:${SPELLED})(?:[- ](?:${SPELLED}))?\\s+(?:per cent|percent)`, // ninety per cent
  `\\b(?:[\\d.,]+|an?)\\s*(?:${MAG})\\b`,                     // 4.55 billion · "a billion or more"
  `\\b[\\d.,]+\\s*(?:acres|miles|tonnes|tons|doses|extracts)\\b`,
  `\\b(?:${SPELLED})(?:[- ](?:${SPELLED}))?\\s+(?:${MAG}|acres|nautical|doses|extracts)\\b`,
].join("|"), "i");

/* An entry with no `facts` block is named for EVERY hard figure it states, not just the
   first. That was the old behaviour and it undercounted badly: Steve Jobs reported one
   figure and states six, Tu Youyou reported one and states three. The backfill needs the
   real list, not a sample.

   An entry that HAS a `facts` block is still skipped entirely, and that is a deliberate
   limit rather than an oversight. Per-figure matching against the block was written and
   tested here on 2026-09-20, and it was wrong on every entry that had done the work:
   Patterson's prose says "4.55 billion" where his block says `4.55 bn yrs`, and "a
   hundred times" where the block says `100×`; Nightingale's "36 per cent" is the block's
   `4,522 / 12,518` restated as a rate. A figure can be sourced and reworded, rounded,
   abbreviated or derived, and nothing short of reading can tell that from an unsourced
   one. Flagging those would train a reader to skip this output, which costs more than the
   case it catches. Promote this to per-figure only with a matcher that survives those
   four cases. */
for (const { file, data } of lives) {
  if (data.facts && data.facts.length) continue;
  const said = new Map();                        // lower-cased wording -> as written
  for (const para of data.copy || [])
    for (const m of para.matchAll(new RegExp(HARD_FIGURE.source, "gi")))
      said.set(m[0].trim().toLowerCase(), m[0].trim());
  if (!said.size) continue;
  const list = [...said.values()].map(x => `"${x}"`).join(", ");
  err(file, `states ${list} with no \`facts\` block — ` +
    `${said.size > 1 ? `${said.size} figures carry` : "the figure carries"} no named source`);
}

/* ---------- the Log: signed opinion, held to the same rules on evidence ----------
   Two wings came down in September 2026 for stating positions nobody stood behind. The
   Log is the answer, not a return: every piece is signed and dated. What a signature does
   not buy is a pass on evidence, so a published piece that states a hard figure needs a
   `## Sources` section, its references must resolve, and nothing marked TODO prints.
   Quotation marks cannot be checked by a machine; /press-proofread reads for those. */
const logS = schema("log");
const LOG_FIELDS = logS ? Object.keys(logS.properties) : [];
const known = { press: new Set([...books, ...adjacent].map(x => x.data.id)), lives: new Set(lives.map(x => x.data.id)),
  atlas: new Set(principles.map(x => x.id)) };
const slugs = new Map();
const today = new Date().toISOString().slice(0, 10);
for (const x of loadLog(ROOT)) {
  const f = x.file, m = x.meta;
  x.problems.forEach(pr => err(f, pr));
  if (!x.fileDate) err(f, "name the file `YYYY-MM-DD-slug.md` — the date orders the Log and the slug is the permalink");
  Object.keys(m).filter(k => !LOG_FIELDS.includes(k)).forEach(k => err(f, `unknown front-matter name \`${k}\` — the Log knows ${LOG_FIELDS.join(", ")}`));
  ["title", "date", "dek", "status"].forEach(k => { if (!m[k]) err(f, `missing \`${k}\` in the front matter`); });
  if (m.status && !["draft", "published"].includes(m.status)) err(f, `\`status\` is "${m.status}" — it must be draft or published`);
  if (m.date && !/^\d{4}-\d{2}-\d{2}$/.test(m.date)) err(f, `\`date\` "${m.date}" must be YYYY-MM-DD`);
  else if (m.date && x.fileDate && m.date !== x.fileDate) err(f, `\`date\` ${m.date} does not match the filename's ${x.fileDate} — rename the file or fix the date`);
  if (slugs.has(x.slug)) err(f, `slug "${x.slug}" is already used by ${slugs.get(x.slug)} — it is the permalink, it must be unique`);
  slugs.set(x.slug, f);
  // a draft still carrying the scaffold's TODOs is unfinished, not wrong; it is held to this once published
  if (!x.published && /\bTODO\b/.test(m.across || "")) continue;
  for (const r of logRefs(x)) {
    const [w, id] = r.split(":");
    if (!known[w]) err(f, `"${r}" — a reference starts press:, lives: or atlas:`);
    else if (!known[w].has(id)) err(f, `"${r}" points at nothing — no ${w === "atlas" ? "principle" : "entry"} has the id "${id}"`);
  }
  if (!x.published) continue;
  if (/\bTODO\b/.test(x.body + JSON.stringify(m))) err(f, "published, and still says TODO — it would print");
  if (!x.body.trim()) err(f, "published with nothing below the front matter");
  const figs = [...new Set([...x.body.split(/^##\s+Sources/im)[0].matchAll(new RegExp(HARD_FIGURE.source, "gi"))].map(q => q[0].trim()))];
  if (figs.length && !hasSources(x.body))
    err(f, `states ${figs.map(q => `"${q}"`).join(", ")} with no \`## Sources\` section — a number with no source does not ship, signed or not`);
  if (!x.across.length) warn(f, "no `across` — the Log argues with the library; name what this piece reads against");
  if (m.date > today) warn(f, `dated ${m.date}, in the future — it will publish with that date`);
}

/* ---------- an entry's corrections point at real ones ----------
   Corrections are matched to entries by hand, in the entry's `corrected` list, because
   matching by name was tried on 2026-09-21 and was wrong both ways: it tied a Field Manual
   correction to Rockefeller's life and missed Harrison's prize entirely. */
for (const { file, data } of [...books, ...adjacent, ...lives])
  (data.corrected || []).forEach(n => {
    if (!Number.isInteger(n) || n < 1 || n > corrections.length) err(file, `\`corrected\` lists ${n}, but the colophon has corrections 1–${corrections.length}`);
  });
/* a half-added person (npm run new person) cannot ship: every TODO must be answered */
people.forEach(x => { const t = JSON.stringify(x); if (/TODO/.test(t)) err(`content/atlas/people.json (${x.name})`, "still has TODOs — answer them, or remove the person until the notes are ready"); });
people.forEach(x => (x.mentions || []).forEach(m => {
  if (!m.to || !m.to.startsWith("lives:") || !known.lives.has(m.to.slice(6))) err(`content/atlas/people.json (${x.name})`, `\`mentions\` points at "${m.to}", which is not a Life on the shelf`);
}));
people.forEach(x => (x.corrected || []).forEach(n => {
  if (!Number.isInteger(n) || n < 1 || n > corrections.length) err(`content/atlas/people.json (${x.name})`, `\`corrected\` lists ${n}, but the colophon has corrections 1–${corrections.length}`);
}));

/* ---------- "Go to the source" has to go to it ----------
   On 2026-09-21, 16 books in reading lists linked to Wikipedia's article about the book —
   four to the author's page — under a heading that promises the source. A Wikipedia link is
   allowed, but only when the line says so, so a reader knows it is a summary. */
for (const { file, data } of [...books, ...adjacent])
  (data.reading || []).forEach((r, i) => {
    if (/wikipedia\.org/.test(r.u || "") && !/wikipedia|reference/i.test(r.a || ""))
      err(file, `reading[${i}] "${r.t}" links to Wikipedia but is labelled as the work itself — link the work (or a library lookup), or say "Wikipedia" in \`a\``);
  });

/* ---------- Wing I also owes a reading list and a dispute ---------- */
for (const { file, data } of books) {
  if (!data.reading || !data.reading.length) err(file, "no `reading` — every title must name where to go next");
  if (!data.contested) warn(file, "no `contested` — say where this is still argued, or say why it isn't");
  (data.figures || []).forEach((f, i) => { if (!f.n || !f.d) err(file, `figures[${i}] needs \`n\` and \`d\``); });
  (data.timeline || []).forEach((t, i) => { if (!t.y || !t.t) err(file, `timeline[${i}] needs \`y\` and \`t\``); });
}

/* ---------- a Life's "Listen" list: episodes, each one opened ----------
   Luca asked for podcasts on Lives (November 2026). An episode line is a citation like any
   other: a link to the episode's own page, which someone played and found to name this person.
   The shape is held here so a half-pasted line — no link, a date in the show's own format, the
   same episode twice — cannot print. http is an error here, not a warning: these are new links,
   and an http episode page is almost always a copy of an https one. */
for (const { file, data } of lives) {
  if (data.listen == null) continue;
  if (!Array.isArray(data.listen) || !data.listen.length) { err(file, "`listen` is empty — list at least one episode, or remove the field"); continue; }
  const seenU = new Map();
  data.listen.forEach((e, i) => {
    const at = `listen[${i}]`;
    if (!e || typeof e !== "object") return err(file, `${at} must be an object: { "show", "ep", "u" }`);
    ["show", "ep", "u"].forEach(k => { if (typeof e[k] !== "string" || !e[k].trim()) err(file, `${at} needs \`${k}\` — ${{ show: "the show's name", ep: "the episode's own title, as the show prints it", u: "the episode's own page" }[k]}`); });
    if (typeof e.u === "string" && e.u) {
      if (!e.u.startsWith("https://") && !httpOK[e.u]) err(file, `${at}.u is not https: ${e.u.slice(0, 60)} — use the https page, or record why in content/http-allowlist.json`);
      if (seenU.has(e.u)) err(file, `${at}.u is the same episode as listen[${seenU.get(e.u)}] — list each episode once`);
      else seenU.set(e.u, i);
    }
    if (e.d != null) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(e.d));
      const ok = m && (() => { const t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return t.getUTCMonth() === +m[2] - 1 && t.getUTCDate() === +m[3]; })();
      if (!ok) err(file, `${at}.d is "${e.d}" — write the date published as YYYY-MM-DD, e.g. "2024-05-02"`);
      else if (e.d > new Date().toISOString().slice(0, 10)) err(file, `${at}.d is ${e.d}, which has not happened yet`);
    }
    if (e.n != null && (typeof e.n !== "string" || !/^[0-9A-Za-z.\-]{1,12}$/.test(e.n))) err(file, `${at}.n is ${JSON.stringify(e.n)} — the episode number as text, e.g. "112", and only if the show numbers its episodes`);
  });
}

/* ---------- every URL must be well-formed and https ---------- */
const walkUrls = (node, file, at = "") => {
  if (node == null) return;
  if (Array.isArray(node)) return node.forEach((v, i) => walkUrls(v, file, `${at}[${i}]`));
  if (typeof node === "object") return Object.entries(node).forEach(([k, v]) => {
    if ((k === "u" || k === "url" || k === "href") && typeof v === "string") {
      let ok = false; try { const u = new URL(v); ok = u.protocol === "https:" || u.protocol === "http:"; } catch {}
      if (!ok) err(file, `${at}.${k} is not a usable URL: ${JSON.stringify(v).slice(0, 60)}`);
      else if (v.startsWith("http://") && !httpOK[v]) warn(file, `${at}.${k} is http, not https — fix it, or record why in content/http-allowlist.json`);
    } else walkUrls(v, file, `${at}.${k}`);
  });
};
[...books, ...adjacent, ...lives].forEach(({ file, data }) => walkUrls(data, file));
walkUrls(sources, "content/atlas/sources.json");

/* ---------- cross-wing links must resolve ---------- */
const pressIds = new Set([...books, ...adjacent].map(b => b.data.id));
const lifeIds = new Set(lives.map(l => l.data.id));
const prIds = new Set(principles.map(x => x.id));
for (const { file, data } of [...books, ...adjacent, ...lives]) {
  (data.across || []).forEach((a, i) => {
    if (!a.to || !a.label) return err(file, `across[${i}] needs \`to\` and \`label\``);
    const [wing, key] = String(a.to).split(":");
    const table = { press: pressIds, lives: lifeIds, atlas: prIds }[wing];
    if (!table) err(file, `across[${i}] points at unknown wing "${wing}"`);
    else if (key && !table.has(key)) err(file, `across[${i}] points at "${a.to}", which does not exist`);
    /* The Press was retired on 2026-10-14 and 36 links from Lives to its titles came out with it.
       Its pages stay, but the library no longer sends a reader there: a Life reads across to
       another Life or to the Atlas. */
    else if (wing === "press" && file.includes("/lives/"))
      err(file, `across[${i}] points at "${a.to}", a title of the Press, which is retired — read across to a Life (lives:<id>) or a lesson in the Atlas (atlas:<id>) instead`);
  });
}

/* ---------- a link the other entry does not return ----------
   content/CLAUDE.md asks for the reciprocal link on the other entry, and nothing checked
   it, so a link could be added from one side and quietly stay one-way. Reported as a
   single line rather than one per pair: this file's own plate rule is that a report
   nobody can read in one glance teaches the reader to skim the warnings that matter.
   `atlas:` links are excluded — the principles carry no `across` of their own, so they
   are one-way by design and not by omission. */
{
  const entryOf = e => (e.file.includes("/lives/") ? "lives:" : "press:") + e.data.id;
  const entries = [...books, ...adjacent, ...lives];
  const out = new Map(entries.map(e => [entryOf(e), new Set((e.data.across || []).map(a => a.to))]));
  const oneWay = [];
  // the retired Press's pages keep the links they were published with; only Lives are asked to return them
  for (const e of lives) {
    for (const a of e.data.across || []) {
      if (!a.to || a.to.startsWith("atlas")) continue;
      const back = out.get(a.to);
      if (back && !back.has(entryOf(e))) oneWay.push(`${entryOf(e)} → ${a.to}`);
    }
  }
  if (oneWay.length)
    warn("content/", `${oneWay.length} across link(s) the other entry does not return: ${oneWay.join(", ")}`);
}

/* ---------- atlas integrity ---------- */
const domIds = new Set(domains.map(d => d.id));
domains.forEach(d => { if (!dcolor[d.id]) err("content/atlas/domain-colors.json", `no colour for domain "${d.id}"`); });
people.forEach((x, i) => {
  const at = `content/atlas/people.json[${i}] (${x.name || "unnamed"})`;
  if (!x.name || !x.domain || !x.take) err(at, "needs `name`, `domain` and `take`");
  if (x.domain && !domIds.has(x.domain)) err(at, `unknown domain "${x.domain}"`);
  (x.p || []).forEach(pid => { if (!prIds.has(pid)) err(at, `unknown principle "${pid}"`); });
  if (!(x.p || []).length) warn(at, "belongs to no principle — will float unconnected in the Atlas");
});

/* ---------- Wing III owes its sources too ----------
   "Lines I kept" prints words under a named, mostly living person. Until 2026-09-20 every
   one of them was a bare string with no record of where it was said, printed as if quoted.

   Two shapes now, and they print differently (keptHTML in theme/press.js):
     { k, s }  a quotation: verbatim, with the episode and timestamp. Checked here.
     "string"  a note, printed "after <name>" and labelled as not a quotation.
   A bare string is therefore honest as it stands and is not warned about. What is an
   error is the half-sourced object: a quotation missing its source, or a source with no
   line. The way to upgrade a note is to re-hear it and give it an `s` — never a guessed
   timestamp, which would print a quotation nobody checked. */
people.forEach(x => {
  (x.kept || []).forEach(k => {
    if (typeof k === "string") return;
    if (!k || !k.k || !k.s)
      err(`content/atlas/people.json (${x.name})`, "a quoted `kept` entry needs both `k` (the line) and `s` (where it was said) — or make it a plain string, which prints as a note");
  });
});
principles.forEach(pr => {
  const n = people.filter(x => (x.p || []).includes(pr.id)).length;
  if (n === 0) warn("content/atlas/principles.json", `principle "${pr.id}" has no people and will not render`);
});
if (!sources.length) warn("content/atlas/sources.json", "the Atlas claims sources — none are listed");

/* ---------- plates line up with lives ---------- */
const platesDir = p("assets/plates");
if (fs.existsSync(platesDir)) {
  const plateIds = fs.readdirSync(platesDir).filter(f => !f.startsWith(".")).map(f => path.basename(f, path.extname(f)));
  plateIds.forEach(id => { if (!lifeIds.has(id)) warn("assets/plates", `${id} has no matching life — it will never be shown`); });
  /* A life carrying `plateless` has been decided, not forgotten — it says why in the
     field, and the entry argues it on the page. Warning about it every run would teach
     the reader of this report to skim the warnings that matter. */
  const byDecision = new Set(lives.filter(l => l.data.plateless).map(l => l.data.id));
  const missing = [...lifeIds].filter(id => !plateIds.includes(id) && !byDecision.has(id));
  if (missing.length) warn("assets/plates", `${missing.length} live(s) with no portrait, showing the press mark: ${missing.join(", ")}`);
  for (const f of fs.readdirSync(platesDir).filter(f => !f.startsWith("."))) {
    const kb = fs.statSync(path.join(platesDir, f)).size / 1024;
    if (kb > 60) warn(`assets/plates/${f}`, `${kb.toFixed(0)} KB — heavy for a plate; re-run the plate tool`);
  }

  /* ---------- a licensed plate owes its credit, and the credit must be on the page ----------
     CLAUDE.md asks for the colophon credit line "in the same change", and until now nothing
     could check it: the licences lived only in colophon prose, so the disclosure could say
     "one CC BY credit" for months after the body had grown to three. An attribution licence
     is breached by a missing credit, not merely untidied, so this is an error. */
  const shell = fs.existsSync(p("templates/shell.html")) ? fs.readFileSync(p("templates/shell.html"), "utf8") : "";
  for (const [id, lic] of Object.entries(plateLic)) {
    if (id.startsWith("_")) continue;
    const at = "content/plate-licences.json";
    if (!lic.licence || !lic.credit) { err(at, `${id} needs both \`licence\` and \`credit\``); continue; }
    if (!lifeIds.has(id)) { err(at, `${id} is not a life — a licence with nothing to license`); continue; }
    if (!plateIds.includes(id)) { warn(at, `${id} has a recorded licence but no plate on disk`); continue; }
    if (!shell.includes(lic.credit))
      err(at, `${id} is ${lic.licence} and its credit line is not in the colophon — the licence requires it`);
  }
}

/* ---------- corrections are append-only, so they must at least be complete ---------- */
corrections.forEach((c, i) => { if (!c.d || !c.t || !c.b) err("content/corrections.json", `[${i}] needs \`d\` (date), \`t\` (title) and \`b\` (body)`); });

/* ---------- nothing half-written may reach the shelf ---------- */
const todos = (node, file, at = "") => {
  if (typeof node === "string") { if (/^\s*TODO\b/.test(node)) err(file, `${at || "value"} is still a TODO`); return; }
  if (Array.isArray(node)) return node.forEach((v, i) => todos(v, file, `${at}[${i}]`));
  if (node && typeof node === "object") Object.entries(node).forEach(([k, v]) => todos(v, file, at ? `${at}.${k}` : k));
};
[...books, ...adjacent, ...lives].forEach(({ file, data }) => todos(data, file));

/* ---------- a livery must be readable, as the reader actually renders it ----------
   Liveries are hand-picked once the palette in tools/new.mjs runs out, and nothing used to
   check them: four entries shipped with prose under WCAG AA on their own covers. The reader
   never renders ink at full strength — its text is faded with opacity over the cover — so
   the check measures what it actually prints.

   It used to read two selectors (the prose and the section heads) and trust the rest. The
   rest is where it failed: on 2026-09-26 the reader's contents rail was at .55 and read under
   4.5:1 on 57 of 67 liveries, and the Field/Period table's labels sat at .75 inside a box at
   .72 — .54, because opacity compounds. So now every reader rule in theme/press.css and
   theme/reading.css that fades text is read, nested fades are multiplied, and the weakest is
   held to AA on every livery. Change an opacity in the reader and this measures the new one.

   The accent is held to AA too: it sets the kicker on the entry page's band and the subtitle
   on the cover, both small text on the cover colour.
   Books, plates and readers keep their liveries in night mode, so one check covers all modes. */
const cssOf = f => fs.existsSync(p(f)) ? fs.readFileSync(p(f), "utf8") : "";
const rulesOf = src => [...src.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .flatMap(m => m[1].split(",").map(sel => ({ sel: sel.trim().split("\n").pop().trim(), body: m[2] })));
const READER = /^(\.rbody|\.toc|\.rmeta|\.tl\b|\.facts|\.figs|\.reading|\.biobox|\.endnav|\.rbar|\.quoteblock|\.keepbox|\.corrbox|\.across|\.bookfind|figure\.plate|\.rs-)/;
const faded = {};
for (const { sel, body } of rulesOf(cssOf("theme/press.css") + cssOf("theme/reading.css"))) {
  const o = [...body.matchAll(/(?:^|;)\s*opacity:\s*([0-9.]+)/g)].pop();   // the last declaration wins, as in the browser
  // text only: not a pseudo-element's rule, not a hover state (it only ever raises), not the progress bar
  if (!o || !READER.test(sel) || /::?(before|after)|:hover|rprog|backdrop/.test(sel)) continue;
  faded[sel] = Math.min(faded[sel] ?? 1, parseFloat(o[1]));
}
const effective = Object.entries(faded).map(([sel, o]) => {
  let v = o;   // a faded rule inside a faded rule prints at the product of the two
  for (const [anc, a] of Object.entries(faded)) if (anc !== sel && sel.startsWith(anc + " ")) v *= a;
  return [sel, +v.toFixed(3)];
}).sort((a, b) => a[1] - b[1]);
const [WEAKEST, FLOOR] = effective[0] || [".rbody .copy", 1], AA = 4.5;
const rgb = h => [0, 2, 4].map(i => parseInt(h.slice(1 + i, 3 + i), 16));
const lum = h => rgb(h).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
  .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const blend = (fg, bg, a) => "#" + rgb(fg).map((v, i) => Math.round(v * a + rgb(bg)[i] * (1 - a)).toString(16).padStart(2, "0")).join("");
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const HEX = /^#[0-9a-fA-F]{6}$/;
const dim = [];
[...books, ...adjacent, ...lives].forEach(({ file, data }) => {
  const { ink, cover, accent } = data;
  if (!HEX.test(ink || "") || !HEX.test(cover || "")) return;   // a malformed colour is the schema's job
  const worst = contrast(blend(ink, cover, FLOOR), cover);
  if (worst < AA) dim.push([file, worst]);
  if (HEX.test(accent || "") && contrast(accent, cover) < AA)
    err(file, `livery accent ${accent} is ${contrast(accent, cover).toFixed(2)}:1 on its cover ${cover}; the entry page's kicker and the cover's subtitle are set in it and need ${AA}:1 — lighten it on a dark cover, darken it on a light one`);
});
// one line for the whole shelf when the reader itself is too faint; one per livery when a livery is
if (dim.length > 3) err("theme/press.css", `\`${WEAKEST}\` prints reader text at ${FLOOR} opacity, which reads under ${AA}:1 on ${dim.length} liveries (worst ${Math.min(...dim.map(d => d[1])).toFixed(2)}:1) — raise it; .8 clears every livery on the shelf today`);
else dim.forEach(([file, v]) => err(file, `livery reads ${v.toFixed(2)}:1 where the reader is faintest (\`${WEAKEST}\`, ink at ${FLOOR} on the cover); needs ${AA}:1 — darken \`cover\` and \`spineC\` together`));

/* ---------- text on a printed surface is measured on that surface ----------
   The check above measures reader text as livery ink on the cover. A plate is not the cover:
   it is a paper mat with its own fixed background. On 2026-09-29 the caption under every
   portrait had no colour of its own, inherited the livery's ink — near-white on most covers —
   and printed at 1.05:1 on the mat, while the livery check, measuring it against the cover,
   passed it. So any rule that fixes a background in hex is a surface; every text rule inside it
   must resolve a colour (its own, or the surface's), and that colour, faded by every opacity on
   the way down, is held to AA on the surface — in each variant of the surface (a .mark plate
   fades itself too). */
const toks = c => c.split(/(?=[.#:[])/).filter(Boolean);
const covers = (a, b) => toks(a).every(t => toks(b).includes(t));   // compound a applies wherever b does
const cssRules = rulesOf(cssOf("theme/press.css") + cssOf("theme/reading.css"));
const prop = (body, k) => [...body.matchAll(new RegExp(`(?:^|;)\\s*${k}:\\s*([^;]+)`, "g"))].pop()?.[1].trim();   // the last declaration wins, as in the browser
const merged = rs => rs.reduce((m, { body }) => ({
  bg: prop(body, "background(?:-color)?")?.match(/^#[0-9a-fA-F]{6}\b/)?.[0] ?? m.bg,
  color: prop(body, "color")?.match(/^#[0-9a-fA-F]{6}$/)?.[0] ?? m.color,
  op: prop(body, "opacity") ? parseFloat(prop(body, "opacity")) : m.op }), { op: 1 });
for (const s of cssRules.filter(r => !r.sel.includes(" ") && /^[a-z]*\.[\w-]+$/.test(r.sel) && merged([r]).bg)) {
  const cls = toks(s.sel).find(t => t.startsWith("."));
  const around = cssRules.filter(r => !r.sel.includes(" ") && toks(r.sel).includes(cls));   // .plate, figure.plate, figure.plate.mark
  const inside = cssRules.filter(r => r.sel.split(" ").length === 2 && toks(r.sel.split(" ")[0]).includes(cls)
    && !/^(img|svg|picture|video)\b|::?(before|after)|:hover/.test(r.sel.split(" ")[1]));
  for (const t of inside) {
    const [outer, el] = t.sel.split(" ");
    const txt = merged(inside.filter(r => r.sel.split(" ")[0] === outer && covers(r.sel.split(" ")[1], el)));
    for (const ctx of [...new Map(around.filter(r => covers(outer, r.sel)).map(r => [r.sel, r])).values()]) {   // one per variant, not per @media copy
      const surf = merged(around.filter(r => covers(r.sel, ctx.sel)));
      if (!surf.bg) continue;
      const color = txt.color || surf.color;
      if (!color) { err("theme/press.css", `\`${t.sel}\` sets no colour, so inside \`${ctx.sel}\` it inherits the livery's ink — but it sits on the ${surf.bg} mat, not the cover; give it (or \`${s.sel}\`) a fixed dark colour`); continue; }
      const a = +(txt.op * surf.op).toFixed(3), v = contrast(blend(color, surf.bg, a), surf.bg);
      if (v < AA) err("theme/press.css", `\`${t.sel}\` inside \`${ctx.sel}\` prints ${color} at ${a} opacity on ${surf.bg}: ${v.toFixed(2)}:1, needs ${AA}:1 — darken the colour or raise the opacity`);
    }
  }
}

/* ---------- the newsletter: a form that posts somewhere real, and a named holder ----------
   The colophon tells readers who holds their address. A form with no named provider would
   make that sentence print with a blank in it. */
{
  const n = one("content/newsletter.json");
  if (n) {
    fieldsOf(schema("newsletter"), n, "content/newsletter.json");
    if (n.action) {
      if (!/^https:\/\/[^\s]+$/.test(n.action)) err("content/newsletter.json", "`action` must be an https:// address from your newsletter service");
      if (!n.provider) err("content/newsletter.json", "`action` is set but `provider` is empty — the colophon has to say who holds subscribers' addresses");
      if (/\/username\/|<|>/.test(n.action)) err("content/newsletter.json", "`action` still has the example's placeholder in it — put your own username in");
    }
  }
}

/* ---------- affiliate links on books: one formula, and never undisclosed ----------
   The house earns from book links (Luca's decision, 2026-11-30), switched off until
   content/affiliate.json names a provider and the editor's id. The colophon promises that
   nothing on the site is hidden from the reader; a link that pays the house and does not say
   so would break that. So: the link is built only in build/affiliate.mjs (a second formula in
   the reader or the entry page could send one of them to the shop unmarked); every printed
   book link takes its rel from that formula; and when it is on, the colophon's disclosure is
   wired in and every link it rewrites carries rel="sponsored". */
{
  const a = one("content/affiliate.json"), F = "content/affiliate.json";
  if (a) {
    fieldsOf(schema("affiliate"), a, F);
    if (!!a.provider !== !!a.id) err(F, a.provider ? "`provider` is set but `id` is empty — put your own affiliate ID in, or empty both to keep affiliate links off" : "`id` is set but `provider` is empty — name the bookseller (\"Bookshop.org\"), or empty both to keep affiliate links off");
    if (a.provider && !PROVIDERS[a.provider]) err(F, `no documented link format for "${a.provider}" in build/affiliate.mjs — the providers it knows are ${Object.keys(PROVIDERS).join(", ")}`);
    if (a.id && !/^[A-Za-z0-9_-]+$/.test(a.id)) err(F, "`id` should be the affiliate ID alone (letters and digits), not a link or a placeholder");
  }
  for (const { file, data } of lives) {
    const bio = data.bio;
    if (!bio || bio.isbn == null) continue;
    if (!isbn13(bio.isbn)) err(file, `bio.isbn "${bio.isbn}" is not a valid ISBN-13 (13 digits starting 978 or 979, check digit included) — copy it from the record you opened`);
    if (bio.u) err(file, "bio has both `u` and `isbn` — `u` says the place to start is not a book; keep one");
  }
  // one formula: no library or bookseller address typed outside build/affiliate.mjs
  const hosts = ["worldcat.org", ...Object.values(PROVIDERS).map(x => x.host)];
  const walk = d => fs.existsSync(p(d)) ? fs.readdirSync(p(d), { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]) : [];
  for (const f of ["theme", "templates", "build"].flatMap(walk)) {
    if (f === path.join("build", "affiliate.mjs") || !/\.(m?js|html|css)$/.test(f)) continue;
    const src = fs.readFileSync(p(f), "utf8"), h = hosts.find(x => src.toLowerCase().includes(x));
    if (h) err(f, `builds a book link to ${h} itself — print bookLink() from build/affiliate.mjs (the reader prints b.bio.href), so a book never goes to a shop by one road and a library by another`);
  }
  // every printed book link carries the rel its formula gave it, sponsored or not
  for (const f of ["build/pages.mjs", "theme/press.js"]) {
    const src = fs.readFileSync(p(f), "utf8"), links = [...src.matchAll(/href="\$\{(L|b\.bio)\.href\}"[^>]*>/g)];
    if (!links.length) err(f, "prints no book link from build/affiliate.mjs — the Life's book must link through bookLink()");
    for (const [tag, v] of links) if (!tag.includes(`rel="\${${v}.rel}"`)) err(f, `a book link (\`${tag.slice(0, 60)}…\`) does not take its rel from the formula — write rel="\${${v}.rel}", so an affiliate link always says rel="sponsored"`);
  }
  if (a && affiliateOn(a)) {
    const line = affiliateColophon(a);
    if (!line.includes(a.provider) || !/commission/.test(line)) err("build/affiliate.mjs", "affiliateColophon() must name the provider and say the house earns a commission");
    if (!fs.readFileSync(p("templates/shell.html"), "utf8").includes("<!--AFFCOLOPHON-->")) err("templates/shell.html", "affiliate links are on, but the colophon has no <!--AFFCOLOPHON--> seam — readers would not be told the house earns from book links");
    if (!/\.replace\(\s*"<!--AFFCOLOPHON-->"\s*,\s*affiliateColophon\(\)\s*\)/.test(fs.readFileSync(p("build/build.mjs"), "utf8"))) err("build/build.mjs", "affiliate links are on, but the build does not fill <!--AFFCOLOPHON--> from affiliateColophon() — the disclosure would not print");
    let n = 0;
    for (const { file, data } of lives) if (data.bio) {
      const L = bookLink(data.bio, a);
      if (L.sponsored) { n++; if (!/\bsponsored\b/.test(L.rel)) err(file, "its book link goes to the bookseller without rel=\"sponsored\" — fix bookLink() in build/affiliate.mjs"); }
    }
    if (!n) warn(F, `affiliate links are on, but no Life's book carries an \`isbn\`, so no link goes to ${a.provider} yet — add bio.isbn from a record you opened`);
  }
}

/* ---------- Captain of the day: a crew the editor picked, every one on the shelf ----------
   The list is chosen by hand so nobody is cast as a captain by default. A name that is not
   a life would print an empty card on the front door. */
{
  const c = fs.existsSync(p("content/captains.json")) ? one("content/captains.json") : null;
  if (c) {
    fieldsOf(schema("captains"), c, "content/captains.json");
    const ids = new Set(lives.map(l => l.data.id));
    for (const id of c.crew || []) if (!ids.has(id)) err("content/captains.json", `"${id}" is not a life on the shelf — use its id from content/lives/`);
    const dup = (c.crew || []).filter((id, i, a) => a.indexOf(id) !== i);
    if (dup.length) err("content/captains.json", `${dup.join(", ")} listed twice — each captain takes one turn`);
  }
}

/* ---------- the share card must say what the shelves say ----------
   assets/og.png prints the counts, and it is only re-rendered by hand (`npm run card`),
   because it needs Chrome. tools/og-card.mjs records what it printed in og.counts.json. */
{
  const said = fs.existsSync(p("assets/og.counts.json")) ? readJSON(p("assets/og.counts.json")) : null;
  // the retired Press is not counted on the card (2026-10-14); a card still naming titles is stale
  const now = { lives: lives.length, people: people.length };
  if (!said) warn("assets/og.png", "no record of what the share card says — run `npm run card` once");
  else if ("titles" in said || ["lives", "people"].some(k => said[k] !== now[k]))
    warn("assets/og.png", `the share card says ${"titles" in said ? said.titles + " titles · " : ""}${said.lives} lives · ${said.people} people; the library holds ${now.lives} lives · ${now.people} people. Run \`npm run card\` and look at it`);
}

/* ---------- each title's share card must still say what the title says ----------
   `npm run card` records the name, claim and cover each card printed. A renamed title or a
   rewritten claim would otherwise keep previewing its old self on every shared link. */
{
  const f = p("assets/cards/index.json");
  const said = fs.existsSync(f) ? readJSON(f) : {};
  const stale = [], missing = [];
  for (const { data: t } of [...books, ...adjacent]) {
    const now = titleStamp(t);
    if (!said[t.id]) missing.push(t.id); else if (said[t.id] !== now) stale.push(t.id);
  }
  // lives: the stamp tools/og-card.mjs writes, from the same function (tools/cards.mjs)
  const LIC = fs.existsSync(p("content/plate-licences.json")) ? readJSON(p("content/plate-licences.json")) : {};
  for (const { data: l } of lives) {
    const now = lifeStamp(ROOT, l, LIC);
    if (!said["l/" + l.id]) missing.push(l.id); else if (said["l/" + l.id] !== now) stale.push(l.id);
  }
  if (missing.length || stale.length)
    warn("assets/cards", `${[...missing.map(i => i + " (no card)"), ...stale.map(i => i + " (card is out of date)")].join(", ")} — run \`npm run card\``);
}

/* ---------- the press mark is drawn in one place ----------
   It was copied by hand into seven files under a comment asking that they change together,
   and the favicon had already drifted. build/mark.mjs is the one drawing now; a copy of the
   pennant's path anywhere else in the source is a second drawing waiting to disagree. */
{
  const { MARK_PATHS } = await import("../build/mark.mjs");
  const walk = d => fs.existsSync(p(d)) ? fs.readdirSync(p(d), { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]) : [];
  for (const f of ["theme", "templates", "build", "tools"].flatMap(walk)) {
    if (f === path.join("build", "mark.mjs") || !/\.(m?js|css|html)$/.test(f)) continue;
    const src = fs.readFileSync(p(f), "utf8");
    if (MARK_PATHS.some(m => src.includes(m))) err(f, "draws the press mark by hand — use {{MARK …}}, {{MARK_MASK}}, {{MARK_FAVICON}} or build/mark.mjs, so there is one drawing");
  }
}

/* ---------- one reading time ----------
   An entry's minutes print in up to six places (the reader, its page, the shelf, search, the
   contents page, the Captain of the day). Until 2026-11-30 the formula sat in build/pages.mjs and
   the reader borrowed its answer; when the shelf, search and the Log took minutes too, a second
   `Math.round(words / 200)` anywhere would have let one entry print two numbers. The formula is
   build/minutes.mjs (minutesFor); everything else prints b.mins or x.mins. npm test holds the
   printed numbers equal; this stops a second count before it is written. */
{
  const walk = d => fs.existsSync(p(d)) ? fs.readdirSync(p(d), { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]) : [];
  const RATE = /Math\.(?:round|ceil|floor)\((?:[^()]|\([^()]*\))*\/\s*(?:1[5-9]\d|2\d\d|3[0-4]\d)\s*\)|WORDS_PER_MINUTE\s*=/;
  for (const f of ["theme", "templates", "build"].flatMap(walk)) {
    if (f === path.join("build", "minutes.mjs") || !/\.(m?js|html)$/.test(f)) continue;
    const src = fs.readFileSync(p(f), "utf8"), m = src.match(RATE);
    if (m) err(f, `counts reading time itself (\`${m[0].slice(0, 48)}\`) — use minutesFor() from build/minutes.mjs, or print the entry's b.mins, so one entry never shows two numbers`);
  }
}

/* ---------- the type rule is kept, not merely stated ----------
   theme/press.css opens with the house's type rule: Garamond for everything read or pressed,
   Plex Mono for data only and never as tracked capitals; square corners, no pills. It was
   written down on 2026-09-26 after 78 elements on the front door had drifted into mono
   capitals and pills one reasonable edit at a time — each a small label, none a decision.
   A rule that lives only in a comment gets the same fate, so the check reads every rule in
   the site's styles, the entry pages' and the share cards'. The one exception is named. */
{
  const EXCEPT = { ".chart-svg .ct": "the lettering printed on the Atlas's chart itself, as a printed chart letters its cartouche" };
  for (const f of ["theme/press.css", "theme/atlas.css", "theme/reading.css", "build/pages.mjs", "tools/og-card.mjs"]) {
    for (const { sel, body } of rulesOf(cssOf(f))) {
      if (EXCEPT[sel]) continue;
      const mono = /font-family:\s*(var\(--mono\)|'IBM Plex Mono')|font:[^;]*var\(--mono\)/.test(body);
      if (mono && /text-transform:\s*uppercase/.test(body))
        err(f, `\`${sel}\` sets Plex Mono in capitals — mono is for data, in its own case; a label is Garamond capitals (13px, .08em)`);
      const pill = [...body.matchAll(/border-radius:\s*([0-9.]+)px/g)].map(x => +x[1]).find(v => v >= 12);
      if (pill) err(f, `\`${sel}\` has a ${pill}px radius — the house has square corners (2px at most on a card; 50% for a true circle)`);
    }
  }
}

/* ---------- one label, one scale ----------
   theme/press.css said "every size on the site is one of these ten" while 22 sizes were
   typed off it (20 of them the house label's 13px, plus a 3.4em drop cap and an inline 16.5px),
   and the label itself (Garamond capitals, 13px, .08em) had been copied by hand into 21 rules
   under 21 names, at three weights. Both were comments, not rules. Now:
   capitals come from class="lbl" alone (build/label.mjs), and a font size is a step of the
   scale, var(--fs-0)…var(--fs-9). A heading that grows with the window may use clamp(). The
   only other sizes allowed are the lettering printed on a book's cover and spine and on the
   Atlas's chart, which are artwork drawn at their own scale, and are named here. */
{
  const ARTWORK = /^(\.ct\b|\.cfoot|\.spine|\.rbook \.(ctitle|csub|cfoot|spine)|\.ect\b|\.efoot|\.chart-svg|\.minimap)/;
  const sizeOf = (prop, v) => {
    v = v.trim();
    if (prop === "font") { if (/^inherit$/.test(v)) return null; v = v.replace(/var\(--(serif|mono)\)/g, ""); }
    if (/clamp\(/.test(v)) return null;
    const m = v.match(/var\(--fs-\d(?:,[^)]*)?\)|\b\d*\.?\d+(?:px|em|rem|pt|%)/);
    return m && !/^var\(--fs-\d/.test(m[0]) ? m[0] : null;
  };
  for (const f of ["theme/press.css", "theme/atlas.css", "theme/reading.css", "build/pages.mjs"]) {
    for (const { sel, body } of rulesOf(cssOf(f))) {
      if (ARTWORK.test(sel)) continue;
      if (/text-transform:\s*uppercase/.test(body))
        err(f, `\`${sel}\` sets its own capitals — a label is class="lbl" (build/label.mjs); give the element that class and keep only its colour, margin and opacity here`);
      for (const d of body.matchAll(/(?:^|;)\s*(font-size|font)\s*:\s*([^;]+)/g)) {
        const z = sizeOf(d[1], d[2]);
        if (z) err(f, `\`${sel}\` sets a ${z} font size — sizes come from the scale in theme/press.css (var(--fs-0)…var(--fs-9); ${z === "13px" ? "13px is var(--fs-1)" : "pick the nearest step"}), or clamp() for a heading that grows with the window`);
      }
    }
  }
  for (const f of ["templates/shell.html", "theme/press.js", "theme/atlas.js", "theme/reading.js", "build/pages.mjs"]) {
    const src = cssOf(f);
    for (const m of src.matchAll(/style="[^"]*\b(text-transform:\s*uppercase|font-size:\s*[0-9.]+(px|em|rem))/g)) {
      const line = src.slice(0, m.index).split("\n").length;
      err(f, `line ${line} sets ${m[1].startsWith("text") ? "capitals" : "a font size"} inline — use class="lbl" for a label, or a step of the scale (var(--fs-N)) in a stylesheet`);
    }
  }
}

/* ---------- an entry opens from a link a reader can keep ----------
   Until 2026-09-29 every book and face in the library was a <button onclick="openReader(…)">:
   144 of them on the front door, and not one link. Cmd-click, "open in new tab" and "copy
   link" did nothing; a screen reader's list of links held 8 items for 65 entries; and the
   entry pages, each with its own share card, were linked from nowhere a crawler could follow.
   For a house whose method is "go to the source", that is the method broken in the wiring.
   An entry is opened by <a ${entryAttrs(how, id)}> now — its own page's address, which the
   library's one click handler (press.js) turns into the reader for a plain click. */
for (const f of ["theme/press.js", "theme/atlas.js"]) {
  const src = cssOf(f);
  for (const m of src.matchAll(/<button\b[^>]*onclick="[^"]*\b(openReader|openLife)\(/g)) {
    const line = src.slice(0, m.index).split("\n").length;
    err(f, `line ${line} opens an entry from a <button> — use <a \${entryAttrs("press"|"lives"|"life", id)}>, so the entry has an address a reader can open in a new tab, copy and share`);
  }
}

/* ---------- capitals are set by the stylesheet, not by the script ----------
   The type rule's check reads text-transform in the stylesheets. The reader's book box printed
   its author as "KIRSTIN DOWNEY · 2009" — Plex Mono in capitals — by calling .toUpperCase() on
   the value, where the check could not see it. A label that wants capitals gets the house's
   label style (Garamond, 13px, .08em, text-transform) and so stays inside the rule. */
for (const f of ["theme/press.js", "theme/atlas.js", "build/pages.mjs"]) {
  const src = cssOf(f);
  for (const m of src.matchAll(/\$\{[^}]*\.toUpperCase\(\)\s*\}/g)) {
    const line = src.slice(0, m.index).split("\n").length;
    err(f, `line ${line} sets a whole value in capitals from the script (${m[0]}) — print it in its own case and give its element the label style, so the type rule can see it`);
  }
}

/* ---------- no fades written inline ----------
   The contrast check reads the stylesheets. On 2026-09-29 the two faintest pieces of text on
   the site were both faded inline, where it could not see them: the footer's wordmark at .62
   (2.74:1) and the colophon's correction dates at .6 (3.43:1). A quieter line takes a quieter
   colour token in theme/press.css; an opacity in a style="" attribute fails here. */
for (const f of ["templates/shell.html", "theme/press.js", "theme/atlas.js", "theme/reading.js", "build/pages.mjs"]) {
  const src = cssOf(f);
  for (const m of src.matchAll(/style="[^"]*\bopacity\s*:/g)) {
    const line = src.slice(0, m.index).split("\n").length;
    err(f, `line ${line} fades text with an inline opacity, out of the contrast check's sight — give it a class in theme/press.css and a colour token (var(--ink-soft) reads 6.25:1 on paper)`);
  }
}

/* ---------- a portrait on the front door catches the light ----------
   Until 2026-11-17 the 158 portraits on the front door changed nothing under a pointer: the only
   hover rule on them was a filter left over from when they rested grey, and it did nothing. Now
   each sits in a .lit frame (a lamp follows the pointer, the plate leans and springs back). A
   new portrait drawn without the frame would quietly be the one dead face on the wall, so every
   plateOrMark() in the engine is held to one; and the light stays a light: no shadow on a plate
   (shadows are the books' alone), and no lean for a reader who has asked for less motion. */
{
  const js = cssOf("theme/press.js"), css = cssOf("theme/press.css");
  for (const m of js.matchAll(/\$\{plateOrMark\(/g)) {
    const before = js.slice(Math.max(0, m.index - 160), m.index), open = before.slice(before.lastIndexOf("<"));
    if (!/^<(a|span)\b[^>]*class="[^"]*\blit\b[^"]*"[^>]*>\s*$/.test(open)) {
      const line = js.slice(0, m.index).split("\n").length;
      err("theme/press.js", `line ${line} draws a portrait outside a .lit frame, so it is the one face that does not catch the light — wrap it: <span class="lit">\${plateOrMark(…)}</span>`);
    }
  }
  for (const m of css.matchAll(/([^{}]*\.lit\b[^{}]*)\{([^}]*)\}/g))
    if (/box-shadow/.test(m[2])) err("theme/press.css", `${m[1].trim()} gives a portrait a shadow — the light on a plate is a light; shadows are the books' alone (CLAUDE.md → Design)`);
  const calm = (css.match(/@media \(prefers-reduced-motion:\s*reduce\)\{([\s\S]*?)\n  \}/g) || []).join("");
  if (!/\.lit\b[^{]*\{[^}]*transform:none/.test(calm))
    err("theme/press.css", "the portraits lean under the pointer even for a reader who asked for less motion — add .lit{transform:none} inside @media (prefers-reduced-motion:reduce)");
}

/* ---------- the book on an entry page catches the light too ----------
   The entry pages are the link other people receive, and until 2026-11-26 the book at the head
   of one (a Life's plate set in its cover) did nothing under a hand: 0° of turn, no lamp, while
   every face on the front door answered. Now the cover is .lit, with the library's own lamp and
   pointer block lifted at build time (THE LAMP, build/pages.mjs), so the two cannot drift. Held
   here: the cover carries the frame and the lifted light and hand, the lamp is lamplight at dusk,
   it lights only for a real hover, the book stops turning for reduced motion, and no rule on the
   cover's light or its plate gives a shadow (shadows are the books' alone: the board keeps its own). */
{
  const f = "build/pages.mjs", src = cssOf(f);
  if (!/class="ebk\b[^"]*\blit\b[^"]*">[\s\S]{0,200}\$\{plate\}/.test(src))
    err(f, "the book on an entry page is drawn outside a .lit frame, so the cover a shared link opens on is the one plate that does not catch the light — keep <div class=\"ebk lit\"> around ${plate} in coverHTML()");
  if (!/\$\{LAMP\}/.test(src) || !/\.lit::after\\\{/.test(src))
    err(f, "the entry page's cover no longer carries the library's lamp — keep const LAMP lifted from .lit::after in theme/press.css, and ${LAMP} in the page's CSS (one lamp, not two)");
  if (!/\$\{HAND\b/.test(src) || !/A portrait is a printed plate/.test(src))
    err(f, "the entry page's cover no longer hears the hand — keep const HAND lifted from press.js's \"A portrait is a printed plate\" block, and ${HAND…} in the page's script");
  if (!/const DUSK_VARS = [^\n]*\$\{GLARE_DUSK\}/.test(src))
    err(f, "the entry page's lamp is daylight at dusk — keep ${GLARE_DUSK} (body.dusk's --glare, lifted from theme/press.css) in DUSK_VARS");
  const outsideHover = src.replace(/@media \(hover:hover\)\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
  if (/\.lit:hover/.test(outsideHover))
    err(f, "the cover's lamp lights on a bare :hover, which sticks on a phone after a tap — put .ebk.lit:hover rules inside @media (hover:hover){…} (motion rule 2)");
  const calm = (src.match(/@media \(prefers-reduced-motion:\s*reduce\)\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g) || []).join("");
  const still = calm.match(/\.ebk\.lit\b[^{]*\{([^}]*)\}/);
  if (!still || !/transform:/.test(still[1]) || /var\(--r[xy]/.test(still[1]))
    err(f, "the book on an entry page turns under the pointer even for a reader who asked for less motion — add .ebk.lit{transform:rotateY(21deg) rotateX(4deg)} (its resting turn, no --rx/--ry) inside @media (prefers-reduced-motion:reduce) (motion rule 5)");
  for (const m of src.matchAll(/([^{}]*(?:\.lit\b|\.eplate\b)[^{}]*)\{([^{}]*)\}/g))
    if (/box-shadow|drop-shadow/.test(m[2])) err(f, `${m[1].trim()} gives the cover's plate or its light a shadow — the light on a plate is a light; shadows are the books' alone, and the board (.ebk) already has its own (CLAUDE.md → Design)`);
}

/* ---------- the house's motion: one thing breathes, the wall feels the hand ----------
   The six rules are stated in theme/press.css above the breath. Until 2026-11-25 nothing on the
   site moved at rest, and nothing said what could: the day one thing was allowed to breathe, the
   next edit could have set the whole wall pulsing. So: only the Captain loops, slowly and a little,
   and stops for a reader who asked for less motion; the wall's neighbours never out-lean the face
   under the hand, and the field never runs without that request checked. */
{
  const BREATHERS = [".cap-plate.lit"];   // motion rule 4: the one object allowed to move at rest
  const css = cssOf("theme/press.css"), js = cssOf("theme/press.js");
  for (const f of ["theme/press.css", "theme/atlas.css", "theme/reading.css", "build/pages.mjs"])
    for (const m of cssOf(f).matchAll(/([^{}]*)\{([^{}]*animation[^{}]*)\}/g))
      if (/\binfinite\b/.test(m[2]) && !BREATHERS.includes(m[1].trim()))
        err(f, `${m[1].trim()} loops forever — only the Captain of the day breathes (motion rule 4, theme/press.css); give it a hand to answer instead, or a single run`);
  for (const f of ["theme/press.js", "theme/atlas.js", "theme/reading.js", "build/pages.mjs"])
    if (/iterations\s*:\s*Infinity/.test(cssOf(f)))
      err(f, "an animation loops forever from the script — only the Captain of the day breathes (motion rule 4, theme/press.css)");
  const kf = (css.match(/@keyframes breathe\{([\s\S]*?)\}\s*\n/) || [])[1];
  const run = (css.match(/\.cap-plate\.lit\{animation:breathe ([\d.]+)s/) || [])[1];
  const amp = (css.match(/\.cap-plate \.cap-img\{scale:calc\(1 \+ var\(--breath,0\) \* ([\d.]+)\)/) || [])[1];
  if (!kf || !run || !amp) err("theme/press.css", "the Captain's breath is missing or rewritten past the check — keep @keyframes breathe, .cap-plate.lit{animation:breathe <s>s …} and .cap-plate .cap-img{scale:calc(1 + var(--breath,0) * <amp>)}");
  else {
    if (+run < 5) err("theme/press.css", `the Captain breathes every ${run}s — a breath is 5s or slower (motion rule 4); faster reads as a pulse asking to be clicked`);
    if (+amp > .02) err("theme/press.css", `the Captain's breath swells it ${(+amp * 100).toFixed(1)}% — 2% at most (motion rule 4); more and the plate is bouncing, not breathing`);
  }
  const calm = (css.match(/@media \(prefers-reduced-motion:\s*reduce\)\{([\s\S]*?)\n  \}/g) || []).join("");
  for (const b of BREATHERS)
    if (!calm.includes(`${b}{animation:none}`))
      err("theme/press.css", `${b} still breathes for a reader who asked for less motion — add ${b}{animation:none} inside @media (prefers-reduced-motion:reduce) (motion rule 5)`);
  const field = js.match(/const FIELD=\{r:(\d+),lean:([\d.]+),spill:([\d.]+)\}/);
  if (!field) err("theme/press.js", "the wall's field is missing or rewritten past the check — keep const FIELD={r:<px>,lean:<deg>,spill:<0–1>} (motion rule 3)");
  else {
    if (+field[2] >= 6) err("theme/press.js", `a neighbour on the wall leans ${field[2]}° — less than the 6° the face under the hand takes, or the hand is lost in the crowd (motion rule 3)`);
    if (+field[3] > .6) err("theme/press.js", `the lamp spills ${field[3]} onto the neighbours — .6 at most, so the face under the hand stays the brightest (motion rule 3)`);
    const at = js.indexOf("const FIELD="), guard = js.slice(at, at + 200);
    if (!/if\(!reduce&&matchMedia\("\(hover:hover\)"\)\.matches\)/.test(guard))
      err("theme/press.js", "the wall's field runs without asking first — open it with if(!reduce&&matchMedia(\"(hover:hover)\").matches) (motion rules 3 and 5)");
    /* The Lives' shelf feels the hand too (2026-11-25): the same field, run on the books. Until
       then only the book under the pointer moved; the day its neighbours did, nothing said they
       had to stay quieter than it, ask about hover and reduced motion first, or stand still in
       the spines view. */
    const gi = js.indexOf("if(!reduce&&matchMedia", at), fields = js.indexOf("const FIELDS=");
    if (fields < 0 || fields < gi || js.slice(gi, fields).includes("\n}"))
      err("theme/press.js", "FIELDS (where the field runs) sits outside the reduce/hover guard — declare const FIELDS=[…] inside if(!reduce&&matchMedia(\"(hover:hover)\").matches){…} (motion rules 3 and 5)");
    else {
      const table = js.slice(fields, js.indexOf("];", fields));
      const shelfSpec = (table.match(/\{on:"\.shelf"[^}]*\}/) || [])[0];
      if (!shelfSpec) err("theme/press.js", "the Lives' shelf is missing from FIELDS — keep {on:\".shelf\",…} so the books beside the one under the hand answer it (motion rule 3)");
      else if (!/still:\(\)=>document\.body\.classList\.contains\("spines"\)/.test(shelfSpec))
        err("theme/press.js", "the shelf's field turns books in the spines view — give its FIELDS entry still:()=>document.body.classList.contains(\"spines\") (motion rule 3)");
      const reach = (shelfSpec || "").match(/reach:([\d.]+)/);
      if (reach && +reach[1] > 3) err("theme/press.js", `the shelf's field reaches ${reach[1]}× FIELD.r — 3 at most, or the whole shelf turns and the book under the hand is lost (motion rule 3)`);
    }
    // the lamp lands on a neighbour, not beside it: until 2026-11-26 the nearest face's light was
    // centred at -29%, off the plate, and changed it by 2.7 of 255; held to the plate's edge, 4.5
    if (!/const edge=v=>Math\.min\(96,Math\.max\(4,v\)\)/.test(js) || !/setProperty\(sx,edge\(/.test(js) || !/setProperty\(sy,edge\(/.test(js))
      err("theme/press.js", "the field's lamp can fall off a neighbour's plate — keep const edge=v=>Math.min(96,Math.max(4,v)) and say the spot through it: setProperty(sx,edge(…)), setProperty(sy,edge(…)) (motion rule 3)");
    // a neighbour book never turns as far as the book under the hand: its follow (tiltBooks) and its turn off the rest
    const tb = js.slice(js.indexOf("function tiltBooks("), js.indexOf("tiltBooks();"));
    if (!/if\(reduce\|\|!matchMedia\("\(hover:hover\)"\)\.matches\)return;/.test(tb))
      err("theme/press.js", "tiltBooks turns books without asking first — open it with if(reduce||!matchMedia(\"(hover:hover)\").matches)return; (motion rule 5)");
    const follow = (tb.match(/"--ry",\(10\+\(x-\.5\)\*-([\d.]+)\)/) || [])[1];
    const restRy = (css.match(/\.book\{[^}]*rotateY\(calc\(var\(--ry,([\d.]+)deg\) \+ var\(--fy,0deg\)\)\)/) || [])[1];
    const hoverRy = (css.match(/\.slot:hover \.book,\.slot:focus-visible \.book\{--ry:([\d.]+)deg/) || [])[1];
    if (!follow || !restRy || !hoverRy)
      err("theme/press.css", "the book's turn is rewritten past the check — keep .book{transform:rotateY(calc(var(--ry,<deg>) + var(--fy,0deg))) …}, .slot:hover .book{--ry:<deg>…} and tiltBooks' (10+(x-.5)*-<deg>) (motion rule 3)");
    else {
      const hand = Math.min(+follow / 2, Math.abs(+restRy - +hoverRy));
      if (+field[2] >= hand) err("theme/press.js", `a neighbour book turns ${field[2]}°, as far as the ${hand}° the book under the hand takes — keep FIELD.lean below it, or the hand is lost along the shelf (motion rule 3)`);
    }
    if (!/\.gloss\{[^}]*opacity:var\(--spill,0\)/.test(css) || !/\.slot:hover \.gloss\{opacity:1\}/.test(css))
      err("theme/press.css", "a book's gloss no longer takes the spill, or the book under the hand no longer takes the whole lamp — keep .gloss{opacity:var(--spill,0)…} and .slot:hover .gloss{opacity:1} (motion rule 3)");
  }

  /* The finger's field. FIELD needs hover, so until 2026-11-25 a phone's wall was dead but for
     the face pressed (1 of 157 answered a drag). TOUCH runs while a finger scrolls the wall, and
     scrolling is the one thing a phone must never feel stick: a touch listener that is not
     passive makes the browser wait on the script before it scrolls. So its numbers are held as
     FIELD's are, it asks reduced motion first, and every touch listener in the engine is passive (the Atlas's ctrl-wheel zoom is not a touch, and must cancel). */
  const touch = js.match(/const TOUCH=\{r:(\d+),lean:([\d.]+),spill:([\d.]+)\}/);
  if (!touch) err("theme/press.js", "the finger's field on the wall is missing or rewritten past the check — keep const TOUCH={r:<px>,lean:<deg>,spill:<0–1>} (motion rule 3, on a phone)");
  else {
    if (+touch[2] >= 6) err("theme/press.js", `a face passing under a finger leans ${touch[2]}° — keep it under the 6° the pressed face takes (motion rule 3)`);
    if (+touch[3] > .6) err("theme/press.js", `the lamp spills ${touch[3]} onto the faces under a finger — .6 at most (motion rule 3)`);
    const at = js.indexOf("const TOUCH="), guard = js.slice(at, at + 200);
    if (!/if\(!reduce&&!matchMedia\("\(hover:hover\)"\)\.matches\)/.test(guard))
      err("theme/press.js", "the finger's field runs without asking first — open it with if(!reduce&&!matchMedia(\"(hover:hover)\").matches) (motion rules 3 and 5)");
  }
  /* The wall's weight (2026-11-26). A fast hand sets what it passes swinging on a spring. A spring
     is the one motion here that runs on after the hand has gone, so it is the one that could
     become a loop nobody asked for, a swing larger than the hand's lean, or a wobble that never
     stops. So: the swing stays under the 6° the face under the hand leans, and with FIELD.lean
     under the 9° a book under the hand turns; the damping settles it within 1.2s (its envelope
     e^(-damp·t/2) reaches 2% at 7.8/damp s, so damp ≥ 6.5) and is under critical (2√k), or it
     creeps back instead of swinging; the frame loop asks for another frame only while something
     still moves, and removes the swing when it settles; and it asks reduced motion first. */
  const spring = js.match(/const SPRING=\{k:([\d.]+),damp:([\d.]+),max:([\d.]+),kick:([\d.]+),slow:([\d.]+),rest:([\d.]+)\}/);
  if (!spring) err("theme/press.js", "the wall's weight is missing or rewritten past the check — keep const SPRING={k:<1/s²>,damp:<1/s>,max:<deg>,kick:<deg/s per px/ms>,slow:<px/ms>,rest:<deg>} (motion rule 3)");
  else {
    const [, k, damp, max, , slow, rest] = spring.map(Number);
    if (max >= 6) err("theme/press.js", `a face swings ${max}° — keep SPRING.max under the 6° the face under the hand leans (motion rule 3)`);
    if (field && max + +field[2] >= 9) err("theme/press.js", `a neighbour book can turn ${max + +field[2]}° (SPRING.max + FIELD.lean) — keep the sum under the 9° the book under the hand turns (motion rule 3)`);
    if (damp < 6.5) err("theme/press.js", `the swing settles in ${(7.8 / damp).toFixed(2)}s — 1.2s at most, so SPRING.damp ≥ 6.5; a frame that keeps swinging is a loop (motion rule 4)`);
    if (damp >= 2 * Math.sqrt(k)) err("theme/press.js", `SPRING.damp ${damp} is at or past critical (2√k = ${(2 * Math.sqrt(k)).toFixed(1)}): the frames creep back instead of swinging, and the weight is lost`);
    if (!(rest > 0) || !(slow > 0)) err("theme/press.js", "SPRING.rest and SPRING.slow must be above 0 — with no rest the loop never stops, with no slow every drift sets the wall swinging (motion rules 2 and 4)");
    const sw = js.slice(js.indexOf("const swing="), js.indexOf("})();", js.indexOf("const swing=")));
    if (!/if\(Math\.abs\(s\.a\)<SPRING\.rest&&Math\.abs\(s\.w\)<SPRING\.rest\*\d+\)\{still\(el\);continue\}/.test(sw)
      || !/if\(on\.size\)raf=requestAnimationFrame\(step\);else\{raf=0/.test(sw)
      || (sw.match(/requestAnimationFrame\(step\)/g) || []).length !== 2)
      err("theme/press.js", "the swing's frame loop has no settle exit — a frame under SPRING.rest must still(el), and step must ask for a frame only if(on.size) (motion rule 4: only the Captain moves at rest)");
    if (!/Math\.abs\(s\.a\)>SPRING\.max\)\{s\.a=Math\.sign\(s\.a\)\*SPRING\.max/.test(sw))
      err("theme/press.js", "the swing is not held at SPRING.max — clamp s.a to ±SPRING.max in step, or a hard push swings a face past the hand's lean (motion rule 3)");
    if (!/return \(el,vx,k,z,h\)=>\{if\(reduce\)return;/.test(sw))
      err("theme/press.js", "the swing runs without asking first — open its push with if(reduce)return; (motion rule 5)");
  }
  for (const f of ["theme/press.js", "theme/atlas.js", "theme/reading.js"])
    for (const m of cssOf(f).matchAll(/addEventListener\(\s*["'](touch(?:start|move)|scroll)["']/g)) {
      const src = cssOf(f); let i = m.index + m[0].length, depth = 1;   // read to the call's own closing paren
      for (; i < src.length && depth; i++) depth += src[i] === "(" ? 1 : src[i] === ")" ? -1 : 0;
      const opts = src.slice(m.index, i).match(/,\s*(\{[^{}]*\})\s*\)$/);
      if (!opts || !/passive\s*:\s*true/.test(opts[1]))
        err(f, `a ${m[1]} listener is not passive — the browser must wait on it before it scrolls; end it with {passive:true} (motion rule 3)`);
    }

  /* The lamps are lit. Until 2026-11-26 pressing Dusk swapped the colours and nothing was lit.
     Now the press sends a wave of lamplight out from the switch (lightTheHouse, press.js). A wave
     is the easiest motion to let slip: called from initTheme it would play on every page load
     for a reader who chose dusk once (and everyone opens on paper, still), unguarded it would
     sweep the wall for a reader who asked for less motion, and a long one is a show, not an
     answer. So it is held: called from the switch's press alone, reduce asked first, on screen
     only, over in 1.2s, played once, and a light, never a shadow. */
  {
    const lamps = js.match(/const LAMPS=\{spread:(\d+),flare:(\d+),out:(\d+)\}/);
    const at = js.indexOf("function lightTheHouse("), body = at < 0 ? "" : js.slice(at, js.indexOf("\n}\n", at));
    if (!lamps || !body) err("theme/press.js", "the lamps' wave is missing or rewritten past the check — keep const LAMPS={spread:<ms>,flare:<ms>,out:<ms>} and function lightTheHouse(on){…} (motion rule 2)");
    else {
      const total = +lamps[1] + Math.max(+lamps[2], +lamps[3]);
      if (total > 1200) err("theme/press.js", `the lamps take ${total}ms to light the house — 1200ms at most (LAMPS.spread + LAMPS.flare); longer and the press becomes a show (motion rule 2)`);
      if (!/^function lightTheHouse\(on\)\{\s*for\(const a of lampsNow\)a\.cancel\(\);lampsNow=\[\];\s*if\(reduce\|\|/.test(body))
        err("theme/press.js", "the lamps' wave runs without asking first — open lightTheHouse with if(reduce||…)return; right after cancelling the last wave (motion rule 5: a travelling wave is motion)");
      const calls = [...js.matchAll(/lightTheHouse\(/g)].map(m => m.index).filter(i => i !== at + "function ".length);
      const press = js.slice(js.indexOf("function toggleTheme("), js.indexOf("\n}\n", js.indexOf("function toggleTheme(")));
      if (calls.length !== 1 || !press.includes("lightTheHouse("))
        err("theme/press.js", `lightTheHouse is called ${calls.length} time(s) — once, from toggleTheme (the switch's press) and nowhere else: a page load in dusk from cp-theme must not play the wave (motion rule 2)`);
      if (!/r\.bottom<0\|\|r\.top>H\|\|r\.right<0\|\|r\.left>W/.test(body))
        err("theme/press.js", "the lamps' wave lights things off screen — keep the viewport test (r.bottom<0||r.top>H||r.right<0||r.left>W) so only what a reader can see is animated");
      if (/requestAnimationFrame|setInterval|iterations/.test(body))
        err("theme/press.js", "the lamps' wave loops or keeps a frame loop running — it plays once, on the Web Animations API, and nothing is left running when it ends (motion rule 4)");
      if (/box-?shadow|boxShadow|drop-shadow|brightness\(0?\.\d/.test(body))
        err("theme/press.js", "the lamps' wave casts a shadow or dims a plate — a lamp is a light: brighten (brightness above 1) and glow, never shade (CLAUDE.md → Design)");
    }
  }

  /* The flag stirs. The masthead's comment promised "the pennant catches the wind on hover" from
     September to 25 November 2026 over an empty rule, and the mark did nothing under a hand. It
     answers now with one gust: held to a single run, short, and off for reduced motion. */
  const stir = css.match(/a\.mark:hover svg \.pn[^{]*\{animation:stir ([\d.]+)s [^;}]*?(\S+)\}/);
  if (!/@keyframes stir\{/.test(css) || !stir) err("theme/press.css", "the mark's flag no longer stirs when pointed at — keep @keyframes stir and a.mark:hover svg .pn{animation:stir <s>s <easing> 1} (motion rule 2)");
  else {
    if (stir[2] !== "1") err("theme/press.css", `the mark's flag stirs ${stir[2]} times — once, then still (motion rule 4: only the Captain loops)`);
    if (+stir[1] > 1.5) err("theme/press.css", `the mark's flag stirs for ${stir[1]}s — 1.5s at most, a gust, not a weather`);
  }
  if (!/@media \(prefers-reduced-motion:reduce\)\{\.mark svg \.pn\{animation:none\}\}/.test(css))
    err("theme/press.css", "the mark's flag stirs for a reader who asked for less motion — add @media (prefers-reduced-motion:reduce){.mark svg .pn{animation:none}} (motion rule 5)");
  if (!/\{\{MARK [^}]*\bpn\b[^}]*\}\}/.test(cssOf("templates/shell.html").match(/<a class="mark"[\s\S]*?<\/a>/)?.[0] || ""))
    err("templates/shell.html", "the masthead's {{MARK}} has lost its pn flag, so the pennant has no class to stir — keep {{MARK size=22 sw=1.2 pn aria}}");
}

/* ---------- the Atlas's motion: a lamp passed over the chart ----------
   Until 2026-11-26 a pointer on the chart lit one person's route and nothing for being near it:
   3 of 92 survey marks answered. LAMP (theme/atlas.js) now lights the marks around the hand. It
   is held to the house's rules like the wall's field: the mark under the hand takes the whole lamp
   and the neighbours less (rule 3), it runs only for a hand that hovers, from passive listeners,
   and only a moving pointer asks for its frame (rules 2 and 4), and its swell stops for a reader
   who asked for less motion while the light stays (rule 5). */
{
  const js = cssOf("theme/atlas.js"), css = cssOf("theme/atlas.css"), F = "theme/atlas.js";
  const lamp = js.match(/const LAMP=\{r:(\d+),spill:([\d.]+)\}/);
  if (!lamp) err(F, "the Atlas's lamp is missing or rewritten past the check — keep const LAMP={r:<px>,spill:<0–1>} (motion rule 3)");
  else {
    if (+lamp[2] > .6) err(F, `the lamp spills ${lamp[2]} onto the marks near the hand — .6 at most, so the mark under the hand stays the brightest (motion rule 3)`);
    if (+lamp[1] > 200) err(F, `the lamp reaches ${lamp[1]}px — 200 at most, or half the chart lights and the hand is lost on it (motion rule 3)`);
  }
  if (!/if \(a\.under\) next\.set\(a\.under, 1\);/.test(js))
    err(F, "the mark under the hand no longer takes the whole lamp — keep if (a.under) next.set(a.under, 1); in lampTick (motion rule 3)");
  if (!/if\(matchMedia\("\(hover:hover\)"\)\.matches\)\{svg\.addEventListener\("pointermove",lampMove,\{passive:true\}\);svg\.addEventListener\("pointerleave",lampOff,\{passive:true\}\);\}/.test(js))
    err(F, "the lamp is wired without asking for a hand that hovers, or not passively — keep if(matchMedia(\"(hover:hover)\").matches){svg.addEventListener(\"pointermove\",lampMove,{passive:true});svg.addEventListener(\"pointerleave\",lampOff,{passive:true});} (motion rules 2 and 3)");
  const mv = js.slice(js.indexOf("function lampMove("), js.indexOf("function lampTick("));
  const asks = (js.match(/requestAnimationFrame\(lampTick\)/g) || []).length;
  if (asks !== 1 || !/requestAnimationFrame\(lampTick\)/.test(mv))
    err(F, `the lamp asks for a frame ${asks === 1 ? "outside lampMove" : asks + " times"} — only a moving pointer may ask, once, from lampMove; a lamp that asks for itself runs at rest (motion rule 4)`);
  const swell = (css.match(/\.chart-svg \.town\{transform-box:fill-box;transform-origin:center;scale:calc\(1 \+ var\(--lamp,0\) \* ([\d.]+)\)/) || [])[1];
  if (!swell) err("theme/atlas.css", "the lamp's swell is missing or rewritten past the check — keep .chart-svg .town{transform-box:fill-box;transform-origin:center;scale:calc(1 + var(--lamp,0) * <amount>);…}");
  else if (+swell > .6) err("theme/atlas.css", `a mark under the hand swells ${(+swell * 100).toFixed(0)}% — 60% at most, or the chart bounces instead of catching the light`);
  if (!/@media \(prefers-reduced-motion:reduce\)\{\.chart-svg \.town\{scale:none\}\}/.test(css))
    err("theme/atlas.css", "the chart's marks still swell for a reader who asked for less motion — add @media (prefers-reduced-motion:reduce){.chart-svg .town{scale:none}}; the light may stay (motion rule 5)");
}

/* ---------- a life finished is stamped ----------
   Until 2026-11-26 finishing a life changed nothing a reader could see: "Read ✓" appeared under
   the book the instant the reader closed, while the book was still in the air. Now, once it is
   home, the mark is pressed into it once (stampHome, press.js). A stamp is the kind of motion that
   drifts into a loop or a welcome, so: one run, never infinite; started only from closeReader,
   never on load; held back for a reader who asked for less motion; and ink, never oxblood, which
   means a correction on this site. */
{
  const css = cssOf("theme/press.css"), js = cssOf("theme/press.js");
  const rules = [...css.matchAll(/([^{}]*\.stamp\b[^{}]*)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
  const kfs = [...css.matchAll(/@keyframes (stamp[\w-]*)\{([\s\S]*?\})\}/g)];
  const runs = rules.filter(([, b]) => /\banimation:/.test(b) && !/animation:none/.test(b));
  if (!kfs.length || !runs.length) err("theme/press.css", "the stamp is missing or rewritten past the check — keep @keyframes stamp{…} and .slot.stamp .book{animation:stamp <s>s <easing> 1} (motion rule 2)");
  for (const [sel, b] of runs) {
    const a = b.match(/animation:\s*([^;}]*)/)[1];
    if (!/ 1$/.test(a.trim()) || /infinite/.test(a)) err("theme/press.css", `${sel} stamps more than once (${a.trim()}) — a stamp runs once: end its animation with 1 (motion rule 4: only the Captain loops)`);
    const s = +(a.match(/([\d.]+)s/) || [])[1]; if (s > 1) err("theme/press.css", `${sel} stamps for ${s}s — 1s at most: a press, not a show`);
  }
  for (const [where, b] of [...rules.map(([s, b]) => [s, b]), ...kfs.map(m => ["@keyframes " + m[1], m[2]])])
    if (/oxblood|#8A2B25|#CE7B6E/i.test(b)) err("theme/press.css", `${where} stamps in oxblood — oxblood means a correction or a dispute and nothing else; ink the mark with var(--ink)`);
  if (!/@media \(prefers-reduced-motion:reduce\)\{\.stamp \.book,[^{]*\{animation:none\}\}/.test(css))
    err("theme/press.css", "the stamp presses for a reader who asked for less motion — keep @media (prefers-reduced-motion:reduce){.stamp .book,…{animation:none}} (motion rule 5)");
  const sh = js.slice(js.indexOf("function stampHome("), js.indexOf("\n}\n", js.indexOf("function stampHome(")));
  if (!sh || !/if\(reduce\|\|[^)]*\)return;[^]*classList\.add\("stamp"\)/.test(sh))
    err("theme/press.js", "stampHome adds the stamp without asking first — return before classList.add(\"stamp\") with if(reduce||…)return; (motion rule 5)");
  const adds = [...js.matchAll(/classList\.(add|toggle)\([^)]*["']stamp["']/g)].filter(m => m.index < js.indexOf("function stampHome(") || m.index > js.indexOf("function stampHome(") + sh.length);
  if (adds.length) err("theme/press.js", "the stamp is set outside stampHome — only a reader closing a life they just finished presses the mark (motion rule 2)");
  const calls = [...js.matchAll(/\bstampHome\(/g)].map(m => m.index).filter(i => i !== js.indexOf("function stampHome(") + 9);
  const close = js.indexOf("function closeReader("), closeEnd = js.indexOf("\n}\n", close);
  if (!calls.length || calls.some(i => i < close || i > closeEnd))
    err("theme/press.js", "stampHome is called from somewhere other than closeReader — a stamp is never on load and never for a life already finished; call it only from the close path (motion rule 2)");
}

/* ---------- the holidays: a tinted wall still reads, and never says "correction" ----------
   Each body.hol-<id> in theme/press.css tints the paper the whole house is read on, so the
   faintest text is measured again on it; --hol draws the masthead's holiday and is held to the
   3:1 a drawing needs, and kept 20° of hue clear of oxblood, the house's colour for a correction.
   build/season.mjs is checked against dates worked out by hand, and must name every palette. */
{
  const css = fs.readFileSync(p("theme/press.css"), "utf8");
  const tok = (block, name) => (block.match(new RegExp(`--${name}:(#[0-9A-Fa-f]{6})`)) || [])[1];
  const root = css.match(/:root\{([\s\S]*?)\}/)[1];
  const inkSoft = tok(root, "ink-soft"), ink = tok(root, "ink"), ox = tok(root, "oxblood");
  const hue = h => { const [r, g, b] = rgb(h).map(v => v / 255), M = Math.max(r, g, b), d = M - Math.min(r, g, b);
    if (!d) return 0; const H = M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return (H * 60 + 360) % 360; };
  const walls = Object.fromEntries([...css.matchAll(/body\.hol-([a-z-]+):not\(\.dusk\)\{([^}]*)\}/g)].map(m => [m[1], m[2]]));
  const hols = Object.fromEntries([...css.matchAll(/body\.hol-([a-z-]+)\{--hol:(#[0-9A-Fa-f]{6})\}/g)].map(m => [m[1], m[2]]));
  const { season } = await import("../build/season.mjs");
  const ids = new Set();
  for (let t = new Date(2026, 0, 1); t < new Date(2028, 0, 1); t.setDate(t.getDate() + 1)) { const s = season(t); if (s) ids.add(s.id); }
  for (const id of ids) {
    const paper = tok(walls[id] || "", "paper"), hol = hols[id];
    if (!paper || !hol) { err("theme/press.css", `build/season.mjs keeps "${id}" but there is no body.hol-${id}:not(.dusk){--paper:…} and body.hol-${id}{--hol:…} — add both`); continue; }
    const soft = contrast(inkSoft, paper), faint = contrast(blend(ink, paper, FLOOR), paper);
    if (soft < AA) err("theme/press.css", `body.hol-${id}: --ink-soft reads ${soft.toFixed(2)}:1 on its paper ${paper}; it needs ${AA}:1 — lighten the paper`);
    if (faint < AA) err("theme/press.css", `body.hol-${id}: the faintest text (${WEAKEST}) reads ${faint.toFixed(2)}:1 on ${paper}; it needs ${AA}:1 — lighten the paper`);
    if (contrast(hol, paper) < 3) err("theme/press.css", `body.hol-${id}: --hol ${hol} is ${contrast(hol, paper).toFixed(2)}:1 on ${paper}; the drawing needs 3:1 — darken it`);
    const dh = Math.abs(hue(hol) - hue(ox)), gap = Math.min(dh, 360 - dh);
    if (gap < 20) err("theme/press.css", `body.hol-${id}: --hol ${hol} sits ${gap.toFixed(0)}° of hue from oxblood ${ox}, which means a correction on this site — move it toward orange, pink or another colour`);
  }
  const want = { "2026-10-31": "halloween", "2026-10-24": null, "2026-11-26": "thanksgiving", "2024-12-01": "thanksgiving",
    "2026-11-30": null, "2026-04-05": "easter", "2027-03-28": "easter", "2026-12-25": "christmas", "2027-01-01": "new-year",
    "2026-07-04": "fourth", "2026-07-05": null, "2026-02-14": "valentine" };
  for (const [day, id] of Object.entries(want)) {
    const got = season(new Date(day + "T12:00"))?.id ?? null;
    if (got !== id) err("build/season.mjs", `${day} should be ${id || "no holiday"}, and the calendar says ${got || "no holiday"}`);
  }
}

/* ---------- report ---------- */
const c = { r: "\x1b[31m", y: "\x1b[33m", g: "\x1b[32m", d: "\x1b[2m", x: "\x1b[0m" };
if (warns.length) { console.log(`\n${c.y}${warns.length} warning(s)${c.x}`); warns.forEach(w => console.log(`  ${c.y}·${c.x} ${w}`)); }
if (errors.length) { console.log(`\n${c.r}${errors.length} error(s)${c.x}`); errors.forEach(e => console.log(`  ${c.r}✗${c.x} ${e}`)); }
if (!errors.length) console.log(`\n${c.g}✓ house rules hold${c.x} ${c.d}— ${lives.length} lives, ${books.length + adjacent.length} retired titles, ${people.length} people, ${corrections.length} corrections, ${loadLog(ROOT).filter(x => x.published).length} Log piece(s)${c.x}`);
process.exit(errors.length ? 1 : 0);
