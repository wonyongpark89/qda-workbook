# Live polls in the lecture decks (brief for implementation)

Week 1 (`lectures/w1/index.html`) has three placeholder slides for live polls, in the style of Mentimeter. Each one is a `.slide.poll` and carries:

- the on-screen question, options or extract, as students should see them;
- a visible "Live poll spec" panel (Type, Display, Timing and so on);
- a machine-readable `<script type="application/json" class="poll-spec">` block with the same settings;
- speaker notes (`<aside class="notes">`) with the tutor's talking points.

| Slide | id | Type | Display | Where |
|---|---|---|---|---|
| 2 | `w1-poll-1` | Multiple choice, one answer | Bar chart, revealed by tutor | Opener, before the session outline. Re-run on Key takeaways (slide 28) and show both rounds side by side |
| 16 | `w1-poll-2` | Multiple choice, one answer | Bar chart, revealed by tutor | After "What is a code?" and the worked example "Choosing a chunk and labelling it". Question: "Which code best captures what the student is doing?" Debrief on slide 17 ("Each code helps you notice something different") |
| 18 | `w1-poll-3` | Open text, 1–3 words, one answer per student (`= 1` in the question source) | Live word cloud, identical answers merged | Right after the poll 2 debrief |

What the live version needs to do:

1. Students join on their phones with the class code (same idea as the workbook sign-in), answers anonymous.
2. The tutor opens and closes voting from the slide; results are hidden until the tutor reveals them (polls 1 and 2) or shown live (poll 3).
3. Poll 1 keeps round 1 results so that a second round can be compared on slide 28.
4. Poll 3 results are kept so they can be shown again in seminar step 1.3.
5. Replace the placeholder bar (`.popts .bar`) and word cloud box (`.pcloud`) with live results; keep the deck's keyboard controls, timer and print-to-PDF working.

The workbook's optional Supabase backend (see `supabase/setup.sql`) is the natural place to store votes.

## Live setup (room 7940)

The polls run on live.wonyongpark.com (repo `wonyongpark89/live-poll`); question text lives in the room, not in this deck. The current question source is in the project files (`live-polls/w1-room-7940-questions.txt`): paste it into **Edit questions** for room 7940.

Sample results for rehearsal (27 students, uneven on purpose) are in `live-poll/admin/samples/7940.json`. Open `https://live.wonyongpark.com/admin/sample-answers.html?room=7940`, keep it open, and step through the four questions in lecturer controls with answering open. Clear responses on each question before teaching.
