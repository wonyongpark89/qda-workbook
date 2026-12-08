// Backend settings. Leave both empty to run without a server: work is then
// saved only in each student's browser (the tutor page shows this browser only).
//
// To connect Supabase, paste your Project URL and your publishable key
// (Project Settings → API Keys). Both are safe to publish: the database only
// allows the functions set up by supabase/setup.sql, which check each
// student's PIN and the tutor password. Never paste the secret key here.
export const SUPABASE_URL = 'https://ayaetvtlgtfwgacbossp.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_2RIOJFIZPYZBOm0yUPNUhA_LZuYVs83';
