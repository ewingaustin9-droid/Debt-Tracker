# Debt-B-Gone

A shared debt tracker for two people. Plain files, no build step.

1. **Supabase**: create a project. In Authentication > Users, choose Add user for each person
   (email, password, tick "Auto confirm user"). In the Authentication settings, turn off new sign-ups.
2. **SQL editor**: run `1-schema.sql`. Then put the two emails and names in `2-people.sql` and run it.
3. **config.js**: paste the project URL and the publishable (anon) key. Never the secret key.
4. **Host**: deploy this folder as a static site (Vercel: no framework, no build command).
5. On each iPhone, open the site in Safari, then Share > Add to Home Screen.

First entry: the person who is owed taps **Set starting debt** on the Balance tab. It counts at once; everything after it needs the other person to accept.

Notifications (optional, free): deploy `supabase/functions/notify` with JWT checking off, put your project address in
`3-notifications.sql` and run it, then open `https://<project>/functions/v1/notify` and copy the key into `config.js` as
`pushKey`. Each person taps **Turn on** in the app. iPhones need iOS 16.4 and the app on the Home Screen.

Negotiating (`4-negotiate.sql`): the other person can answer a request with another amount, a reason and a picture.

Scanning receipts and note screenshots runs on the phone (`reader.js`, with the open-source Tesseract reader in
`vendor/ocr`). It is free, needs no key, and pictures never leave the device.

With `config.js` empty, the app runs as a demo; tap the round button to switch between the two people.

Tests: `cd tests && npm install && npm test` (needs Playwright installed). They run the real SQL in a local Postgres
and drive the app as two people.
