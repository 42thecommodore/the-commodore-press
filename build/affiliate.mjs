/* The book link — the one formula. A Life's book (`bio`) is linked in two places, the reader
   (theme/press.js, from the data build/build.mjs ships) and the entry page (build/pages.mjs),
   and until 2026-11-30 each built its own WorldCat search. Both now print what bookLink()
   returns, and `npm run check` fails on a library or provider address typed anywhere else.

   Affiliate links are the house's way of earning (Luca's decision, 2026-11-30), switched OFF
   until content/affiliate.json carries a `provider` and the editor's own `id`. Off, every
   link is exactly what it was: a `bio.u` page as given, a book as a WorldCat search.

   On, a book goes to the provider under the editor's account, with rel="sponsored", and the
   colophon says so (affiliateColophon). Only a book: the house knows a `bio` is a book, and
   which edition, when it carries an ISBN-13. A `bio.u` (an article, an archive, an exhibition)
   is never rewritten, and neither is a book with no ISBN — some `bio` entries without `u` are
   papers and pamphlets, and a guessed shop search for one would sell a reader nothing real.

   THE LINK FORMAT is Bookshop.org's own, as quoted in search results on 2026-11-30, NOT read on
   bookshop.org itself (the network here refuses it): "bookshop.org/a/YourAffiliateID/ISBN",
   with the ID "a number shown at the top of your profile page" — the Authors Guild's copy of
   Bookshop's author brochure, authorsguild.org/app/uploads/2020/03/Bookshop_Author_Brochure.pdf
   (a third party's copy, not Bookshop's site; a Hugo plugin, github.com/jsonbecker/plugin-bookshop,
   shows the same shape). No documented search-link form turned up, so none is used. Confirm the format on Bookshop's
   affiliate help page before the ID is set (dashboard/research-leads.md). */
import fs from "node:fs";

const FILE = new URL("../content/affiliate.json", import.meta.url);

/* Providers whose link format the house has a documented source for. A provider not listed
   here cannot be switched on: the check says so, rather than the build guessing a URL. */
export const PROVIDERS = {
  "Bookshop.org": { host: "bookshop.org", link: (id, isbn) => `https://bookshop.org/a/${encodeURIComponent(id)}/${isbn}` },
};

export function readAffiliate() {
  try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { return {}; }
}

/* On only when both are set and the provider is one the house has a format for. */
export const affiliateOn = (a = readAffiliate()) => !!(a && a.provider && a.id && PROVIDERS[a.provider]);

const strip = s => String(s || "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/* An ISBN-13 as printed ("978-0-14-…" or bare), checked by its check digit. null if not one. */
export function isbn13(s) {
  const d = String(s || "").replace(/[-\s]/g, "");
  if (!/^97[89]\d{10}$/.test(d)) return null;
  const sum = [...d.slice(0, 12)].reduce((t, c, i) => t + +c * (i % 2 ? 3 : 1), 0);
  return (10 - sum % 10) % 10 === +d[12] ? d : null;
}

/* { href, rel, at, sponsored } for a Life's `bio`. `at` names where the link goes, for the
   reader's "Find the book — <at>" line. */
export function bookLink(bio, a = readAffiliate()) {
  if (bio.u) return { href: bio.u, rel: "noopener", at: "", sponsored: false };
  const isbn = isbn13(bio.isbn);
  if (isbn && affiliateOn(a))
    return { href: PROVIDERS[a.provider].link(a.id, isbn), rel: "sponsored noopener", at: a.provider, sponsored: true };
  return { href: `https://search.worldcat.org/search?q=${encodeURIComponent(strip(bio.t) + " " + bio.a)}`, rel: "noopener", at: "WorldCat", sponsored: false };
}

/* The colophon's disclosure, generated from the same file, so it cannot be on while the
   links are off or off while they are on. Empty when off. Leading space: it follows a sentence. */
export function affiliateColophon(a = readAffiliate()) {
  if (!affiliateOn(a)) return "";
  return ` Where a book is linked to ${a.provider}, the link carries the editor's affiliate account, and the house earns a small commission if you buy it there. Every book here was chosen for the reader before any link was made; a book the house has no edition number for still links to a library search.`;
}
