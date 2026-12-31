# Coding Workbook (EDUC6530)

An interactive workbook for two seminars on qualitative data analysis, following
Miles, Huberman & Saldaña, *Qualitative Data Analysis: A Methods Sourcebook*.
Students work through a small fictional interview study (two international
students' experiences of speaking English in seminars) from first codes to a
checked claim.

Live site: https://wonyongpark89.github.io/qda-workbook/ · Tutor view: add `#/tutor`

## What's in it
| Part | Steps |
|---|---|
| 0 Study brief (before Session 1) | Two research questions, the two students, clickable analysis model |
| 1 Coding (Session 1) | 1.1 First codes (Mina’s first answer, no list) · 1.2 Code Transcript 1 · 1.3 Compare with a partner (notes under each answer + sample coding) · 1.4 Build your codebook · 1.5 Code Transcript 2 |
| 2 From codes to claims (Session 2) | 2.1 Group codes into themes · 2.2 Compare the two students · 2.3 Write a claim · 2.4 Check your claim |

Students make every code themselves. There is no starter list: three questions
(`prompts` in `content/steps.json`) help anyone who is stuck. The only ready-made
codes are in the sample coding in step 1.3.

Steps open in order. Each one opens when the step before it is complete, and what
counts as complete is in `needs` in `content/steps.json`: 1.1 two codes, 1.2 five
codes, 1.3 one note, 1.4 three codes defined, 1.5 five passages, 2.1 two themes,
2.2 one written observation, 2.3 a claim with one passage of evidence, 2.4 two
checks, a decision and a reason for every claim. The study brief only needs "Done".
Part 2 also stays closed until the tutor opens it. A completed step stays open.

For a student who missed a session, the tutor presses "Let through" beside their
name under Progress. They can then open steps in any order, in the parts that are
open. A step still only gets its tick when it is complete. This is saved with the
part locks in `classes.locks` under `letThrough`, by the workbook's random id, so
no names are visible to the class and the database needs no change.

Passages marked "Doesn't fit" in 1.5 come back beside the table in 2.2 and are
labelled in the evidence list in 2.3 and the interviews in 2.4. Codes first made in
1.5 are defined at the end of that step (`defineNew`), which students can put off.
The weak and strong theme in 2.1 is `example` in `content/steps.json`; it comes from
another topic so that it doesn't suggest themes for this study.

The two students are Mina (first language Japanese, first semester) and Karim
(first language Arabic, second semester). Transcript 2 (Karim) partly complicates the obvious claim that students stay
quiet because of their English. That is what step 2.4 works on.

Print view (`#/print`) turns everything into a portfolio; use the browser's "Save as PDF".

Tutor view (`#/tutor`): class progress, everyone's codes overlaid on each
transcript, one student's work for projecting (with "Hide names" and a projector
size), pooled codebook, class matrix, students' themes, PIN resets,
"Let through" for students who missed a session, and part locks.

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
| `content/study.json` | Research questions, participants, the analysis model text |
| `content/steps.json` | Parts, steps, phases, minutes, readings, instructions, `prompts`, and `turns` (which part of a transcript a step shows). `guide` is the one instruction on the page: the last line whose numbers have all been reached is shown (each view passes its own counts, such as `codes`, `notes` or `evidence`). `instructions` sits behind "Need help?". `needs` is what a student must do before the next step opens, with the message shown if they try to move on early |
| `content/codebook.json` | Colour palette for students’ codes |
| `content/tactics.json` | The four checks used in step 2.4 (condensed from Chapter 11) |
| `content/scripts/1.json`, `2.json` | Transcripts: `turns` of `{ "s": "I" or "P", "t": "text" }` |
| `content/samples/partner-1.json` | Sample coding of Transcript 1 used in step 1.3 |

Lecture decks for the two sessions are in `lectures/w1/` and `lectures/w2/`.
Each ends with a seminar run sheet that follows `content/steps.json`.

Coded segments are stored as character positions within a paragraph, so
editing a transcript after students have started coding will shift their
highlights. Finalise scripts before the session.

## Design
The interface was redesigned with the [unslop](https://github.com/heydamir/unslop)
skill by Damir Sokolovsky (CC BY 4.0). Neutral ink on grey, with colour kept for
students’ codes and a yellow highlighter stroke for “you are here”. Fonts
(Newsreader, Public Sans, both SIL OFL) are in `assets/fonts/`.

## Publishing
GitHub Pages publishes `main` automatically, usually within a minute. Progress is
under the repository's Actions tab ("pages build and deployment"). If a run stays
queued with no jobs listed, cancel it and push a new commit: re-running it does
not always start a new job.

## Running locally
Any static server, e.g. `npx http-server .` then open http://localhost:8080.
Opening `index.html` directly from disk will not work (content is fetched).
