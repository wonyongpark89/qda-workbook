# Coding Workbook (EDUC6530)

An interactive workbook for two seminars on qualitative data analysis, following
Miles, Huberman & Saldaña, *Qualitative Data Analysis: A Methods Sourcebook*.
Students read, jot, code, compare, revise a codebook and write memos on a small
fictional interview study (secondary teachers' experiences of giving feedback).

Live site: https://wonyongpark89.github.io/qda-workbook/

## What works now
- Join with class code + name (stored in the browser; becomes the login later).
- Dashboard with progress, resume and Print. Students stay on one computer and browser; print or save as PDF is the take-home copy.
- Part 0 Study brief, Part 1 (quick check, jottings on Script A),
  Part 2 (codebook, coding Scripts A and B, side-by-side partner comparison table plus a sample coding overlay, codebook revision, Memo 1).
- Print view (`#/print`) produces the portfolio; use the browser's "Save as PDF".
- Parts 3 to 5 are listed as locked.

## Editing content (no code needed)
Everything students read lives in `content/`:

| File | What it holds |
|---|---|
| `content/study.json` | Research question, participants, the analysis model text |
| `content/steps.json` | Parts, steps, phases, minutes, readings, instructions, memo prompts |
| `content/codebook.json` | Starter codes (label, kind, colour, definition) and colour palette |
| `content/quickcheck.json` | Quick-check questions |
| `content/scripts/A.json`, `B.json` | Transcripts: `turns` of `{ "s": "I" or "P", "t": "text" }` |
| `content/samples/partner-A.json` | Sample partner coding used in step 2.3 |

Note: coded segments are stored as character positions within a paragraph, so
editing a transcript's wording after students have started coding will shift
their highlights. Finalise scripts before the session.

## Data
All work is one JSON document per student (see `assets/js/store.js`,
`emptyState`). It is saved in `localStorage` under the class code and name, so
it stays in that browser on that computer: clearing browser data or using a
private window loses it. There is no file download/upload; students keep a copy
by printing or saving a PDF.

`localAdapter` has `load / save / current`; a Supabase or Firebase adapter can
implement the same methods later, keyed by `classCode` + `name`. The
JSON export/import helpers in `store.js` are kept for that migration but are
not shown in the interface.

## Running locally
Any static server, e.g. `npx http-server .` then open http://localhost:8080.
Opening `index.html` directly from disk will not work (content is fetched).
