<p align="center">
  <img src="docs/social-preview.png" alt="Free and open source dental booking system: no double bookings, a waitlist, reminders and a dashboard, shown with a large 3D tooth and a confirmed appointment on a phone" width="820">
</p>

<h1 align="center">Open Source Dental Appointment Booking System</h1>

<p align="center">
  Online booking for a dental clinic, with a cancellation waitlist, email reminders and a staff dashboard. Free to host yourself.
</p>

<p align="center">
  <a href="https://github.com/kapoordeepanshu/open-source-dental-booking/actions/workflows/ci.yml"><img src="https://github.com/kapoordeepanshu/open-source-dental-booking/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2347c5" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/Next.js-16-14203b" alt="Next.js 16">
  <img src="https://img.shields.io/badge/Supabase-Postgres-2e9e83" alt="Supabase Postgres">
</p>

<p align="center">
  <a href="#try-it-in-two-minutes">Try it</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="#deploy-to-vercel">Deploy</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="#-need-help-hire-me">Hire me</a>
</p>

![Dental clinic booking page: a large 3D tooth beside the headline, a booking button, and the next free check-up times](docs/screenshots/home.png)

![Dental treatment list with prices and free times, beside a 3D jaw that lights up the teeth each treatment is usually about](docs/screenshots/treatments.png)

## What it is

This is a complete **dental appointment booking web app** for one clinic. Patients pick a treatment, a dentist and a free time, without making an account. Staff see the day, answer requests, and set hours, treatments and days off.

It deals with two problems that cost clinics money:

- **Double bookings.** PostgreSQL itself refuses two overlapping appointments for a dentist, however many people press the button at once. It isn't just a check in the page.
- **Empty chairs.** Reminder emails let patients confirm, move or cancel with one link. When someone cancels, everyone on the waitlist who fits that time is emailed, and the first to claim it gets it.

## Features

**For patients**

- Book as a guest: treatment, dentist (or anyone who is free), day and time
- Instant confirmation, or a request that holds the time until the clinic approves it. You choose per treatment.
- A private link to confirm, reschedule, cancel or add the appointment to a calendar
- A waitlist for when nothing suits
- Works on phones, tablets and computers, with the keyboard and with screen readers

**For the clinic**

- Day schedule with a column per dentist, and requests waiting for an answer at the top
- Add phone bookings, move or cancel appointments, mark no-shows, keep notes for the team
- Weekly hours with breaks, days off for one dentist or the whole clinic, clean-up time between patients
- Reports: no-shows, cancellations, and how many cancelled times were filled again
- An email log that shows what was sent, delivered or bounced, with a button to send again
- Admin and staff roles

**Under the hood**

- Row-level security on every table, with tests for each role
- Emails are saved in the same transaction as the booking, so one can't happen without the other
- Correct across daylight saving changes, in any time zone
- Tested against a real Supabase stack in CI

| Choose a time | The day at a glance |
|---|---|
| ![Online dental booking form with a week of free appointment times](docs/screenshots/booking.png) | ![Dental clinic staff dashboard with a schedule for three dentists](docs/screenshots/day-schedule.png) |
| **Reports** | **Working hours** |
| ![Report of no-shows, cancellations and refilled appointments by week](docs/screenshots/reports.png) | ![Weekly working hours editor for a dentist](docs/screenshots/working-hours.png) |

<p align="center">
  <img src="docs/screenshots/phone-home.png" alt="Dental booking home page on a phone" width="240">
  <img src="docs/screenshots/phone-times.png" alt="Choosing an appointment time on a phone" width="240">
  <img src="docs/screenshots/phone-booked.png" alt="Confirmed dental appointment on a phone" width="240">
</p>

## Try it in two minutes

You need [Node.js](https://nodejs.org) 22.12 or newer. You don't need Docker, Supabase or an email account.

```bash
git clone https://github.com/kapoordeepanshu/open-source-dental-booking.git
cd open-source-dental-booking
npm install
npm run demo
```

- Patient site: http://localhost:3000
- Staff dashboard: http://localhost:3000/staff, with `admin@demo.example` and `demo-password`

The demo has a made-up clinic, three dentists and eight weeks of history. It sends no email; read the messages under **Staff > Emails**. Use `npm run demo -- --reset` for fresh data. The demo is for your own computer only.

## Installation

For a real clinic you need a [Supabase](https://supabase.com) project, and a [Resend](https://resend.com) account to send email.

**1. Get the code**

```bash
git clone https://github.com/kapoordeepanshu/open-source-dental-booking.git
cd open-source-dental-booking
npm install
```

**2. Create the database**

Create a project at [supabase.com/dashboard](https://supabase.com/dashboard), then run:

```bash
npx supabase login
npx supabase link --project-ref your-project-ref
npx supabase db push
```

The project ref is the part before `.supabase.co` in your project URL. In the dashboard, also turn off new sign-ups under **Authentication > Sign In / Providers**. Patients need no account, and you invite staff yourself.

**3. Add your settings**

```bash
cp .env.example .env.local
```

Fill in `.env.local`. Every setting is explained [below](#configuration).

**4. Create your admin account and start**

```bash
npm run create-admin -- you@example.com "Your Name"
npm run dev
```

The first command prints a link. Start the app, then open the link to choose your password.

**5. Set up the clinic**

In the dashboard, go through **Clinic settings**, **Treatments**, then **Dentists and hours**. Patients can book as soon as a dentist has a treatment and working hours.

## Configuration

These go in `.env.local` on your computer, or in your host's environment variables.

| Setting | Meaning | Default | Example | Where to get it |
|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project | required | `https://abcd.supabase.co` | Supabase: Project Settings > Data API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public key, limited by the access rules | required | `sb_publishable_...` | Supabase: Project Settings > API Keys |
| `SUPABASE_SECRET_KEY` | Full access for the server. Keep it secret. | required | `sb_secret_...` | Supabase: Project Settings > API Keys |
| `APP_URL` | Public address, used in email links | required | `https://book.example.com` | Your domain |
| `LINK_SECRET` | Signs the private links, 32 characters or more | required | 64 random characters | The command below |
| `CRON_SECRET` | Protects the scheduler address, 16 characters or more | required | 64 random characters | The command below |
| `RESEND_API_KEY` | Sends email. Without it, emails are only logged. | none | `re_...` | [resend.com/api-keys](https://resend.com/api-keys) |
| `EMAIL_FROM` | Sender. Required with `RESEND_API_KEY`. | none | `Your Clinic <bookings@example.com>` | A domain verified at [resend.com/domains](https://resend.com/domains) |
| `RESEND_WEBHOOK_SECRET` | Shows delivered and bounced emails | none | `whsec_...` | [resend.com/webhooks](https://resend.com/webhooks) |

Make a random secret:

```bash
node -e "console.log(crypto.randomBytes(32).toString('hex'))"
```

These are changed in the dashboard, under **Clinic settings**:

| Setting | Meaning | Default |
|---|---|---|
| Time zone and currency | Used for every time and price | `Europe/London`, `GBP` |
| Offer a time every | Gap between start times | 15 minutes |
| Shortest notice to book | How soon someone can book | 120 minutes |
| How far ahead people can book | Furthest day offered | 60 days |
| Online changes close | After this, patients have to call | 2 hours before |
| Upcoming appointments per email address | Stops one person filling the diary | 5 |
| Shortest notice for waitlist offers | Later cancellations aren't offered | 60 minutes |
| Send reminders | When the reminder goes out | 24 hours before |
| Send booking alerts to | Where the clinic is told about bookings | empty, no alerts |

## Usage

**A patient books.** They choose "White filling" on the home page, pick Tuesday 11:15 with Dr Osei, and type their name, email and phone. They get a confirmation with a private link.

**A treatment needs checking first.** Open **Treatments > Root canal > Edit** and turn on approval. New bookings arrive as requests. The time is held, and the patient hears back when you press **Confirm** or **Decline**.

**Someone cancels.** The patient opens their link and cancels. Everyone on the waitlist who matches that treatment, dentist, date and time of day gets an email. The first to press **Claim this time** has it.

**A patient phones.** Press **Add appointment** on the day view. Staff can book outside normal hours, but never on top of another appointment.

**A dentist is away.** Open the dentist and add **Time off**. Those times disappear from the booking page.

**A colleague needs access.** Open **Team** and add them. They get a link to choose a password.

## Deploy to Vercel

1. Finish steps 2 and 3 of the [installation](#installation), and push your copy to GitHub.
2. In Vercel, choose **Add New > Project** and import the repository.
3. Add the settings from the first table as environment variables, with `APP_URL` set to your real address. Deploy.
4. Run `npm run create-admin` on your computer with the same settings in `.env.local`. It prints a link to your live site.
5. In Resend, add a webhook to `https://your-site/api/webhooks/resend` for the delivered, bounced, complained and failed events. Put its secret in `RESEND_WEBHOOK_SECRET` and deploy again.
6. Set up the schedule below.

### Reminders and retries

Something has to call `/api/cron` every few minutes, to queue reminders and send emails that are due. Open [`supabase/schedule.sql`](supabase/schedule.sql), put in your address and `CRON_SECRET`, and run it once in the Supabase SQL editor. It calls your site every 5 minutes.

`vercel.json` also has a daily call as a safety net. On its own that's too slow for good reminders. Any other scheduler works too:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://your-site/api/cron
```

### Another host

It's a normal Next.js app, so `npm run build` and `npm start` run it on any Node.js server. Put it behind a proxy that sets `X-Real-IP`, because the limits on repeated requests use it.

## Troubleshooting

| Problem | What to do |
|---|---|
| "Check your environment variables" | The message names the setting that is missing or wrong. |
| No times to book | The dentist needs the treatment ticked, working hours on that day, and to be open for booking. Check the shortest notice too. |
| Emails say "Not sent, email is off" | Set `RESEND_API_KEY` and `EMAIL_FROM`, then restart or deploy again. |
| Emails fail | Open the message under **Staff > Emails** to see the reason. Usually the sending domain isn't verified in Resend. |
| Reminders don't arrive | Check the schedule. The end of `supabase/schedule.sql` has a query that shows the latest calls. |
| A password link expired | Use "Forgot your password?", or run `npm run create-admin` again. |
| The demo won't start | Check `node --version` is 22.12 or newer, and that ports 3000 to 3002 are free. Set the `PORT` environment variable to use others. |

## Tests

```bash
npm test                          # unit and database tests
npx playwright install chromium   # once
npm run test:e2e                  # browser tests on a production build
```

The database tests start their own PostgreSQL. They include 25 people booking the same time at once, two people claiming one waitlist offer, and what each role may read or change. The browser tests cover booking, rescheduling, cancelling, the waitlist, the dashboard, and accessibility checks on phone, tablet and desktop. CI also runs both against a real Supabase stack.

## FAQ

<details>
<summary><strong>Is there a free open source dental appointment booking system?</strong></summary>

Yes, this one. It has the MIT license, so you can use, change and sell it. You only pay for hosting, and for email if you go past the free amounts.
</details>

<details>
<summary><strong>How do you prevent double booking of appointments?</strong></summary>

With a PostgreSQL exclusion constraint: the database rejects any appointment that overlaps another one for the same dentist, including clean-up time. It holds for patients, staff and direct database changes alike. A second rule stops one patient holding two overlapping appointments.
</details>

<details>
<summary><strong>How does the cancellation waitlist work?</strong></summary>

Patients choose a treatment, a range of dates and a time of day. When a matching appointment is cancelled, moved or declined, all of them get an email with a claim link. The first to claim it gets it, and the others see that the time has gone.
</details>

<details>
<summary><strong>Can I use it for a doctor, physio, vet or salon?</strong></summary>

Yes, with small changes. Treatments, staff and hours are all data. The wording says "dentist" and "treatment", and the 3D teeth on the home page are one component, `src/components/mouth-stage.tsx`, which you can replace.
</details>

<details>
<summary><strong>Is it HIPAA or GDPR compliant?</strong></summary>

It isn't certified for either, and software alone can't make a clinic compliant. It stores names, contact details, appointment times and short notes, not medical records. Before using it with real patients, check your legal duties, your agreements with your hosting and email providers, and how long you keep data.
</details>

<details>
<summary><strong>Do patients need an account?</strong></summary>

No. They book as a guest and manage the appointment from a signed private link in their email. Only staff sign in.
</details>

<details>
<summary><strong>Does it send SMS or WhatsApp reminders?</strong></summary>

Not in this version. Reminders go by email. Online payments and several branches aren't included either. One installation serves one clinic.
</details>

<details>
<summary><strong>Can I host it for free?</strong></summary>

You can try it on the free plans of Supabase, Vercel and Resend. Vercel's free plan is for non-commercial use, and free Supabase projects pause when nobody uses them, so a working clinic should plan for paid hosting.
</details>

<details>
<summary><strong>Can I change the colours, logo and text?</strong></summary>

Yes. The clinic's name, introduction and contact details are in **Clinic settings**. Colours and the font are set at the top of `src/app/globals.css` and in `src/app/layout.tsx`, and the logo is `public/icon.svg`.
</details>

<details>
<summary><strong>Does it work with my practice management software?</strong></summary>

There is no ready-made link to Dentrix, Open Dental or similar software. The data is in a standard PostgreSQL database, so an integration can be built on top.
</details>

---

## 🤝 Need help? Hire me

I'm **Deepanshu Kapoor**, the developer behind this dental booking system. If you'd rather not set it up yourself, or need something bespoke, I can help:

- ✅ **Installation & launch**: Supabase, Vercel, domain and email set up for you
- 🎨 **Branding & design**: your logo, colours and pages to match your clinic
- 🧩 **Custom features**: SMS reminders, online payments, several branches, integrations
- 🔄 **Migration**: move your existing appointments and patients' details across
- 🛠️ **Ongoing support & maintenance**

📧 **Email:** [deepanshukapoor756@gmail.com](mailto:deepanshukapoor756@gmail.com?subject=Dental%20booking%20enquiry)
🐙 **GitHub:** [@kapoordeepanshu](https://github.com/kapoordeepanshu)

If this helps you, please ⭐ **star the repo**. It helps other clinics find it.

---

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md). Found a security issue? Please follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## License

[MIT](LICENSE) © Deepanshu Kapoor. The 3D teeth are original and have the same license.

The scroll animation uses [GSAP](https://gsap.com), which is free for commercial use but has [its own license](https://gsap.com/standard-license), not MIT. It is installed from npm and isn't copied into this repository.

<sub>Keywords: dental appointment booking system, open source dental software, dentist online booking, dental clinic website, appointment scheduling software, patient booking app, dental waitlist software, no-show reminder emails, Next.js booking app, Supabase booking system.</sub>
