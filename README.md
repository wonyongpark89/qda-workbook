# Coding Workbook (EDUC6530)

An interactive workbook for two seminars on qualitative data analysis, following
Miles, Huberman & Saldaña, *Qualitative Data Analysis: A Methods Sourcebook*.
Students work through a small fictional interview study (secondary teachers'
experiences of giving feedback) from first read to tested conclusions.

Live site: https://wonyongpark89.github.io/qda-workbook/ · Tutor view: add `#/tutor`

## What's in it
| Part | Steps |
|---|---|
| 0 Study brief | Research question, five teachers, clickable analysis model |
| 1 Getting ready (before Session 1) | 1.1 Quick check · 1.2 First read of Script A with jottings |
| 2 First-cycle coding (Session 1) | 2.1 Codebook · 2.2 Code A · 2.3 Compare with a partner (on-screen table + sample overlay) · 2.4 Revise codebook · 2.5 Code B · 2.6 Memo 1 |
| 3 Building the dataset (between sessions) | 3.1 Code C · 3.2 Code D · 3.3 Memo 2 · 3.4 Cluster codes into categories · 3.5 Draft pattern codes |
| 4 Patterns to conclusions (Session 2) | 4.1 Pattern map · 4.2 Assertions with evidence · 4.3 Cross-case matrix · 4.4 Tactics for generating meaning · 4.5 Testing with Script E · 4.6 Quality standards |
| 5 Consolidation (after Session 2) | 5.1 Analytic summary · 5.2 Audit trail (generated) |

Print view (`#/print`) turns everything into a portfolio; use the browser's "Save as PDF".

Tutor view (`#/tutor`): class progress, everyone's codes overlaid on each
script, one student's work for projecting (with "Hide names" and a projector
size), pooled codebook, class matrix, students' pattern codes, PIN resets, and
part locks.

## Saving and the server
- **Without a server** (`assets/js/config.js` empty): work is saved in each
  student's browser only. The tutor view shows workbooks in that browser.
- **With Supabase**: students sign in with class code + name + PIN; work saves
  to the server as they go and is cached in the browser, so a dropped
  connection loses nothing. Setup: [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md).

The database (`supabase/setup.sql`) has two tables closed to the public key;
everything goes through functions that check the PIN or tutor password.

## Editing content (no code needed)
| File | What it holds |
|---|---|
| `content/study.json` | Research question, participants, the analysis model text |
| `content/steps.json` | Parts, steps, phases, minutes, readings, instructions, memo prompts |
| `content/codebook.json` | Starter codes (label, kind, colour, definition) and colour palette |
| `content/quickcheck.json` | Quick-check questions |
| `content/tactics.json` | The 13 + 13 Chapter 11 tactics and the five quality standards |
| `content/scripts/A–E.json` | Transcripts: `turns` of `{ "s": "I" or "P", "t": "text" }` |
| `content/samples/partner-A.json` | Sample coding of Script A used in step 2.3 |

Coded segments are stored as character positions within a paragraph, so
editing a transcript after students have started coding will shift their
highlights. Finalise scripts before the session.

## Running locally
Any static server, e.g. `npx http-server .` then open http://localhost:8080.
Opening `index.html` directly from disk will not work (content is fetched).
