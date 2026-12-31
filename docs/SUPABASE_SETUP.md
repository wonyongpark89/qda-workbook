# Connecting the workbook to Supabase

About 15 minutes. You need a free Supabase account. Until you finish these
steps the site still works, but each student's work is saved only in their own
browser.

## 1. Create a project
1. Go to <https://supabase.com/dashboard> and sign in.
2. Choose **New project**. Name it `qda-workbook`, pick a region close to your
   students, and set a database password (store it somewhere safe; the
   workbook doesn't need it). The free plan is enough.
3. Wait a minute or two for the project to start.

## 2. Create the tables and functions
1. In the left menu open **SQL Editor**, then **New query**.
2. Open [`supabase/setup.sql`](../supabase/setup.sql) in this repository,
   copy all of it, paste it into the editor and press **Run**.
   You should see "Success. No rows returned".

## 3. Create your class
In a new SQL query, change the class code and the tutor password, then run:

```sql
insert into public.classes (code, tutor_hash, locks)
values ('EDUC6530', extensions.crypt('choose-a-tutor-password', extensions.gen_salt('bf')),
        '{"2": true}')
on conflict (code) do update set tutor_hash = excluded.tutor_hash;
```

- The class code is what students type to join (not case sensitive).
- The tutor password opens the tutor page. Running the statement again with a
  new password changes it.
- Part 2 (Session 2) starts locked. Open it from the tutor page when it's time.
  Each student also has to complete step 1.5 before step 2.1 opens for them,
  unless you press "Let through" beside their name under Progress.
- For a second class, run it again with another code.

## 4. Copy two values
Open **Project Settings → API Keys** (and **Project Settings → Data API** for
the URL):
- **Project URL**, like `https://abcdefgh.supabase.co`
- **Publishable key**, starting `sb_publishable_` (an older project may show
  an `anon` `public` key instead; that works too)

Do **not** use the secret / `service_role` key.

## 5. Paste them into the site
1. On GitHub, open `assets/js/config.js` and select the pencil (Edit).
2. Fill in the two lines:
   ```js
   export const SUPABASE_URL = 'https://abcdefgh.supabase.co';
   export const SUPABASE_KEY = 'sb_publishable_...';
   ```
3. Select **Commit changes**. GitHub Pages updates in about a minute.

## 6. Check it works
1. Open the site. The join screen now asks for a **PIN**.
2. Join as a test student with your class code, any name and a 4-digit PIN,
   answer a quick-check question, and watch the top bar say "Saved".
3. Open `…/qda-workbook/#/tutor` (there's a "Tutor view" link under the join
   form), enter the class code and tutor password. Your test student appears
   under **Progress**.
4. In Supabase, **Table Editor → workbooks** shows one row per student.

## Good to know
- **Forgotten PINs:** tutor page → Progress → Reset PIN, then tell the student
  the new one.
- **Same name twice:** two students with the same name in one class would share
  a workbook, and the second would need the first one's PIN. Ask students to
  use their full name.
- **How secure it is:** the publishable key in `config.js` is meant to be
  public. The tables refuse it entirely; it can only call the workbook's
  functions, which check the student's PIN or the tutor password. A 4-digit PIN
  protects coursework from casual snooping. It isn't bank-grade.
- **Free plan pausing:** Supabase pauses free projects after a period without
  use. Open the workbook (or the Supabase dashboard) a day before each session.
  If it's paused, choose **Restore** in the dashboard. Students' work stays in
  their browsers meanwhile and is sent when the server is back.
- **Backups and exports:** Table Editor → workbooks → Export to CSV. Each row's
  `data` column is the student's whole workbook as JSON.
- **End of module:** to delete a class's data, run
  `delete from public.workbooks where class_code = 'EDUC6530';`
