# Contributing

Bug fixes, features, docs and translations are all welcome.

## Getting started

```bash
npm install
npm run demo
```

The demo runs the whole app at http://localhost:3000 with made-up data. It needs no Docker and no accounts.

## How it fits together

- `supabase/migrations` holds the tables, the booking rules and the row-level security policies. Booking, rescheduling and the waitlist are database functions, so they stay correct when two people act at once.
- `src/app/(public)` is the patient side, `src/app/staff` is the dashboard.
- `src/lib/supabase/server.ts` explains which database client to use. Staff pages use the signed-in person's own access.
- Emails are written to `email_outbox` in the same transaction as the change, then sent by `src/lib/email/send.ts`.
- `scripts/local` is a small stand-in for the parts of Supabase the demo needs. It is not meant for real use.

## Before opening a pull request

```bash
npm run typecheck
npm run lint
npm test
npx playwright install chromium   # once
npm run test:e2e
```

CI runs the same tests against a real local Supabase stack.

- Keep pull requests to one change.
- Add tests for anything touching bookings, the waitlist or access rules.
- Put a schema change in a new migration. Don't edit one that is already released.
- Show dates and times in the clinic's time zone, with the helpers in `src/lib/time.ts`.
- Keep the interface accessible: labels on inputs, visible focus, 44px touch targets.

## Reporting bugs

Open an issue with the steps, what you expected and what happened. Never include real patient details. For security problems, see [SECURITY.md](SECURITY.md).
