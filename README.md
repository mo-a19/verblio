# Verblio

*Learn. Speak. Connect. Grow.* A marketplace for private online language lessons.

Private lessons, courses with quizzes and certificates, credit and earnings, messages, lesson notes and progress, competitions, and dashboards for students, teachers, parents and admins.

## What is real and what is in test mode

| Part | State |
|---|---|
| Accounts, roles, search, availability, booking, moving, cancelling, reviews, settings | Real |
| Courses, messages, lesson notes, progress, competitions | Real |
| Card payments | Pretend payments when `TEST_PAYMENTS=1`. Stripe Checkout when `STRIPE_SECRET_KEY` is set (a live key also needs `PAYMENTS_LIVE=1`). Never tried against a real Stripe account |
| Teacher payouts | Sent by hand outside the site, then recorded in the ledger by a super admin |
| Email | Sent through Resend when `RESEND_API_KEY` and `EMAIL_FROM` are set. With `DEV_MAILBOX=1` on your computer, kept at `/dev/mail`. Otherwise sign-up is refused, because nobody could confirm their account |
| Video | A labelled test room (own camera only), until `DAILY_API_KEY` is set. The Daily connection has not been tried against a real account |
| Sample courses | Six invented courses. Add or hide them at `/admin/courses` |
| Teachers created by `npm run seed` | Invented sample data |
| Child accounts, parent consent, safety reports | Real, but the wording and the consent method need a lawyer before any child uses the site |
| Teacher interviews and background checks | Done by your team. The site records them and blocks approval without them |
| Terms and privacy pages | Drafts that need a lawyer |

## Run it on your computer

You need Node.js 22 or newer. Everything else is installed by the first command.

```
npm install
node scripts/setup-env.mjs
npm run db
```

`npm run db` starts a local database and keeps running. In a second window:

```
npm run generate
npm run migrate
npm run seed
npm run dev
```

Open http://localhost:3000. Sample logins are written to `.data/demo-login.txt`, which Git ignores.

## Checks

| Command | What it does |
|---|---|
| `npm test` | Booking rules, daylight saving, 50 people booking one slot, the money ledger, courses, messages, competitions |
| `npm run check` | Opens every page as every role on a running local copy. Seed first |
| `npm run typecheck` | Code types |

## Put it online

1. Create a PostgreSQL 14+ database with the `btree_gist` extension (Neon has it).
2. Set the variables from `.env.example` on the host. Generate new secrets, and leave `DEV_MAILBOX` empty.
3. Point `UPLOAD_DIR` at a folder that survives redeploys.
4. Build with `npm install` and `npm run build`. Then run `npm run migrate` and `npm start`.
5. Sign up on the site as the owner and confirm the email. Then run `npm run make-super-admin -- owner@example.com` with the live `DATABASE_URL`.
6. Open `/admin/settings`. Under Connections, press "Send a test email" and "Check Stripe".
7. In Stripe, add the webhook address `/api/webhooks/stripe` and put its secret in `STRIPE_WEBHOOK_SECRET`.
8. Call `POST /api/jobs` every 15 minutes with `Authorization: Bearer <JOBS_SECRET>`. It sends reminders and closes old holds.

## Set up email (needed for sign-up)

1. Make an account at resend.com, add your domain and copy the DNS records it shows to where you bought the domain.
2. When the domain says Verified, create an API key.
3. On your hosting, set `RESEND_API_KEY` to that key and `EMAIL_FROM` to an address on that domain, like `Verblio <hello@yourdomain.com>`. Restart the site.

To try it before you have a domain, use `EMAIL_FROM=onboarding@resend.dev`. Resend then delivers only to the address of your own Resend account.
People who signed up earlier get a new link when they log in.

## Try Stripe without real money

1. In the Stripe dashboard, switch to test mode (a sandbox) and copy the secret key. It starts with `sk_test_`.
2. Set `STRIPE_SECRET_KEY` to it and restart the site. Stripe replaces the practice payments.
3. Public pages don't mention the test key; only `/admin` does. Stripe's own payment page shows its test badge, which can't be removed. Buy a paid course with card 4242 4242 4242 4242, any future date and any CVC.
4. For the webhook, choose the events `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `checkout.session.expired`.

`npm run seed` refuses to run on anything but a local database.

## Where things are

- `src/modules` business rules (bookings, slots, settings, lessons, video, email)
- `src/app` pages, `src/app/actions` form actions, `src/app/api` endpoints
- `prisma` database tables and migrations. Double booking is blocked by the database itself
- `src/lib/session.ts` who may see what
