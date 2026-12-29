# 100 Day Challenge

One good habit, one hundred days, one road from Marathon to Athens. English and Spanish.

People join with an email code, light a flame each day with a photo or a few words, and share a private link to their road. A day can be saved one day late; after that the count starts again. The rules are in `app/days/rules.ts`, and nothing else decides what counts.

Every tenth day opens a gate with a voice journal, which is written down by Whisper on Workers AI. There is also an oath with witnesses, circles of friends, calls on a late day and a relay of torches; their rules are in `workers/gates.ts`.

These private pages test the risky parts on real phones, and one brings in earlier days:

| Page | Question |
| --- | --- |
| `/lab/share` | Does a story picture reach Instagram, WhatsApp and Facebook? |
| `/lab/reminders` | Does a reminder arrive with the app closed? |
| `/lab/book` | Can 100 full-size photos become one PDF? |
| `/lab/import` | Brings in days done before using the app (photos, dates and words) |
| `/lab/road` | Does the 3D road run smoothly, and with which drawing engine? |

The test pages are closed unless opened once with `?key=…`.

## Run it

```sh
npm install
npm run setup      # writes .env with new keys and prints the address to open
npm run migrate    # creates the tables of the local database
npm run dev
npm run seed       # 100 sample photos, needed by the book page
npm run models     # only after changing scripts/bake-models.ts: rebuilds the temple and gates (about 40 seconds)
npm run stills     # only after changing the look of the road, with the app running: takes the still pictures again (about 3 minutes)
npm run plants -- <folder>  # only after changing scripts/bake-plants.*: needs the original models, see public/road/LICENSE.txt
node scripts/make-icons.mjs   # only after changing the icon
```

Voice to text only runs on Cloudflare. `REMOTE=1 npm run dev` uses a signed-in account for it; without it, recordings are kept but not written down.

`npm test` runs the tests of the rules, `npm run test:app` walks through the built app in a browser in both languages (first time: `npx playwright install chromium`), and `npm run typecheck` checks types. A text missing in one language fails the type check.

## Where things are

- `app/routes` pages, `app/i18n` every text in both languages
- `app/road` the 3D road, `app/story` the story picture, `app/book` the printed book
- `workers/book` the finished book: its contents, the background PDF job with versions, the ZIP of everything, and the import of earlier days
- `app/days` the rules of a day, photos, and days waiting on the phone without a connection
- `app/parts` pieces shared by several pages
- `workers` the server: sign-in, data, reminders, page access and the PDF job
- `migrations` the database tables
- `cloudflare.config.ts` what it uses on Cloudflare

## The book

`app/book/render.ts` draws the whole book as one web page. The Book tab shows that page, and the `book` workflow prints it to PDF, so both are always the same. `app/book/flow.ts` runs inside the page and carries long texts over to new pages. Raise `EDITION` in `workers/book/contents.ts` when the design changes enough for people to print again.

When running as root on Linux, the local printing browser needs `--no-sandbox`.

## Put it online

Every push to `main` goes live through Cloudflare Workers Builds. Before merging a change that adds a file to `migrations`, apply it with `npx cf d1 migrations apply <database id>`. Before merging one that adds a secret to `cloudflare.config.ts`, add the secret to the Worker. `KEEPER_EMAIL` is where reports about cheers and pages go. `VAPID_PRIVATE_JWK` must stay the same, or existing reminders stop working, and changing `AUTH_SECRET` signs everyone out.
