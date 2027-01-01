"use client";

import { CalendarDays, ChartColumn, Ellipsis, ExternalLink, Hourglass, ListChecks, LogOut, Mail, Settings, Stethoscope, Tag, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const DAILY = [
  { href: "/staff", label: "Day", Icon: CalendarDays },
  { href: "/staff/appointments", label: "Appointments", Icon: ListChecks },
  { href: "/staff/waitlist", label: "Waitlist", Icon: Hourglass },
  { href: "/staff/reports", label: "Reports", Icon: ChartColumn },
];
const SETUP = [
  { href: "/staff/dentists", label: "Dentists and hours", Icon: Stethoscope, admin: false },
  { href: "/staff/services", label: "Treatments", Icon: Tag, admin: false },
  { href: "/staff/emails", label: "Emails", Icon: Mail, admin: false },
  { href: "/staff/team", label: "Team", Icon: Users, admin: true },
  { href: "/staff/settings", label: "Clinic settings", Icon: Settings, admin: true },
];

type Props = { clinic: string; person: string; admin: boolean; requests: number; signOut: () => Promise<void> };

export function StaffNav({ clinic, person, admin, requests, signOut }: Props) {
  const path = usePathname();
  const here = (href: string) => (href === "/staff" ? path === "/staff" : path.startsWith(href));
  const badge = (href: string) =>
    href === "/staff/appointments" && requests > 0 ? (
      <span className="rounded-full bg-wait-pale px-2 text-sm font-bold tabular-nums text-wait">
        {requests}
        <span className="sr-only"> waiting for approval</span>
      </span>
    ) : null;
  const item = ({ href, label, Icon }: (typeof DAILY)[number]) => (
    <li key={href}>
      <Link href={href} aria-current={here(href) ? "page" : undefined} className="flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium hover:bg-white aria-[current]:bg-mark aria-[current]:font-semibold aria-[current]:text-white">
        <Icon aria-hidden className="size-5" />
        <span className="flex-1">{label}</span>
        {badge(href)}
      </Link>
    </li>
  );
  const onMore = path.startsWith("/staff/more") || SETUP.some((s) => here(s.href));

  return (
    <>
      <nav aria-label="Staff" className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r border-line bg-mist p-4 lg:flex">
        <p className="flex items-center gap-2.5 px-3 pb-5 pt-2 font-bold leading-tight">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" width={28} height={28} />
          {clinic}
        </p>
        <ul className="space-y-1">{DAILY.map(item)}</ul>
        <p className="px-3 pb-1.5 pt-6 text-sm text-soft">Set up</p>
        <ul className="space-y-1">{SETUP.filter((s) => admin || !s.admin).map(item)}</ul>
        <div className="mt-auto border-t border-line pt-3">
          <p className="truncate px-3 py-1 text-sm text-soft">{person}</p>
          <Account signOut={signOut} />
        </div>
      </nav>

      <nav aria-label="Staff" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        <ul className="grid grid-cols-5">
          {[...DAILY, { href: "/staff/more", label: "More", Icon: Ellipsis }].map(({ href, label, Icon }) => {
            const on = href === "/staff/more" ? onMore : here(href);
            return (
              <li key={href}>
                <Link href={href} aria-current={on ? "page" : undefined} className="relative flex min-h-15 flex-col items-center justify-center gap-0.5 text-xs font-medium text-soft aria-[current]:font-bold aria-[current]:text-mark">
                  <Icon aria-hidden className="size-5.5" />
                  {label === "Appointments" ? "Bookings" : label}
                  <span className="absolute left-1/2 top-1 ml-1.5">{badge(href)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

function Account({ signOut }: Pick<Props, "signOut">) {
  const look = "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left font-medium hover:bg-white";
  return (
    <>
      <Link href="/" className={look}><ExternalLink aria-hidden className="size-5" />Patient site</Link>
      <form action={signOut}><button className={look}><LogOut aria-hidden className="size-5" />Sign out</button></form>
    </>
  );
}

export function MoreMenu({ admin, person, signOut }: Pick<Props, "admin" | "person" | "signOut">) {
  return (
    <div className="max-w-md">
      <ul className="divide-y divide-line border-y border-line">
        {SETUP.filter((s) => admin || !s.admin).map(({ href, label, Icon }) => (
          <li key={href}><Link href={href} className="flex min-h-14 items-center gap-3 font-semibold"><Icon aria-hidden className="size-5 text-mark" />{label}</Link></li>
        ))}
      </ul>
      <p className="mt-8 px-3 text-sm text-soft">Signed in as {person}</p>
      <Account signOut={signOut} />
    </div>
  );
}
