# 100 Day Challenge

One good habit, one hundred days, one road from Marathon to Athens. English and Spanish.

This is phase 1: four test pages that prove the risky parts on real phones before the app is built.

| Page | Question |
| --- | --- |
| `/lab/share` | Does a story picture reach Instagram, WhatsApp and Facebook? |
| `/lab/reminders` | Does a reminder arrive with the app closed? |
| `/lab/book` | Can 100 full-size photos become one PDF? |
| `/lab/road` | Does the 3D road run smoothly, and with which drawing engine? |

The test pages are closed unless opened once with `?key=…`.

## Run it

```sh
npm install
npm run setup      # writes .env with new keys and prints the address to open
npm run dev
npm run seed       # 100 sample photos, needed by the book page
npm run models     # only after changing scripts/bake-models.ts: rebuilds the temple and gates (about 40 seconds)
node scripts/make-icons.mjs   # only after changing the icon
```

`npm test` runs the tests and `npm run typecheck` checks types. A text missing in one language fails the type check.

## Where things are

- `app/routes` pages, `app/i18n` every text in both languages
- `app/road` the 3D road, `app/story` the story picture, `app/book` the printed book
- `workers` the server: page access, reminders and the PDF job
- `cloudflare.config.ts` what it uses on Cloudflare

## Put it online

`npm run deploy -- --secrets-file .env` the first time, then `npm run deploy`. The keys in `.env` must stay the same, or existing reminders stop working.
