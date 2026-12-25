# Debt-Tracker (Tally)

A shared debt tracker for two people. Plain files, no build step.

1. **Supabase**: create a project. In Authentication > Users, choose Add user for each person
   (email, password, tick "Auto confirm user"). In the Authentication settings, turn off new sign-ups.
2. **SQL editor**: run `1-schema.sql`. Then put the two emails and names in `2-people.sql` and run it.
3. **config.js**: paste the project URL and the publishable (anon) key. Never the secret key.
4. **Scanning receipts and note screenshots** (optional): in Edge Functions, create a function named `read-receipt` and paste in
   `supabase/functions/read-receipt/index.ts`. Under Edge Functions > Secrets add `ANTHROPIC_API_KEY`, a key from
   platform.claude.com. Each scan is billed to that key. Pictures are read once and not stored.
   Without this step everything else works and Scan shows an error.
5. **Host**: deploy this folder as a static site (Vercel: no framework, no build command).
6. On each iPhone, open the site in Safari, then Share > Add to Home Screen.

First entry: use Confirm > Add debt for the starting amount, and have the other person accept it.

With `config.js` empty, the app runs as a demo; tap the round button to switch between the two people.

Tests: `cd tests && npm install && npm test` (needs Playwright installed). They run the real SQL in a local Postgres
and drive the app as two people.
