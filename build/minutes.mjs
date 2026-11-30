/* Reading time — the one formula. A reader meets the same minutes for one entry in up to five
   places (the reader, the entry page, the Lives shelf, search, the contents page; the Captain of
   the day; a Log piece, its listing and the front door's Log band), so the number is counted
   here, once, at build, and every one of them prints what this returns. A second formula
   anywhere would let two of them disagree; `npm test` holds the shelf, the contents page and the
   reader to the entry page for every Life.

   `text` is the plain text a reader reads (no tags, no Markdown link targets); what counts as
   that text is the caller's — build/pages.mjs (wordsOf) for an entry, build/log.mjs for a piece. */
export const WORDS_PER_MINUTE = 210;
export const minutesFor = text => Math.max(2, Math.round(String(text || "").trim().split(/\s+/).length / WORDS_PER_MINUTE));
