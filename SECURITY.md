# Security policy

This app holds patients' names and contact details, so security reports come first.

## Reporting a vulnerability

Please **don't open a public issue**. Email **deepanshukapoor756@gmail.com** with:

- what the issue is and what it allows
- steps to reproduce it
- the version or commit you tested

Never include real patient data.

## Checklist for clinics

- Keep `SUPABASE_SECRET_KEY`, `LINK_SECRET` and `CRON_SECRET` out of the browser, the repository and chat messages.
- If `LINK_SECRET` leaks, change it. Every private link already sent stops working, and new emails carry new links.
- In Supabase, turn off new sign-ups under Authentication > Sign In / Providers. Staff are invited from the dashboard.
- Give people the Staff role unless they need to change settings, and remove them when they leave.
- On your own server, put a proxy in front that sets `X-Real-IP` itself. The limits on repeated requests rely on it. Vercel does this for you.
- Turn on database backups in Supabase.
- Don't store medical records here. The app is for appointments, and it has not been certified for HIPAA or any similar standard.
