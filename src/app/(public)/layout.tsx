import { Phone } from "lucide-react";
import Link from "next/link";
import { getClinic } from "@/lib/clinic";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const clinic = await getClinic();
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="btn absolute left-4 top-2 z-50 -translate-y-20 focus:translate-y-0">
        Skip to content
      </a>
      <header className="sticky top-0 z-30 bg-white">
        <div className="wrap flex min-h-18 items-center justify-between gap-4">
          <Link href="/" className="flex min-h-11 items-center gap-2.5 text-lg font-bold leading-tight">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" width={30} height={30} />
            {clinic.name}
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
            {[["/#treatments", "Treatments"], ["/#team", "Our team"], ["/#visit", "Visit us"]].map(([href, label]) => (
              <Link key={href} href={href} className="hidden min-h-11 items-center rounded-full px-4 font-semibold hover:bg-mist lg:flex">
                {label}
              </Link>
            ))}
            {clinic.phone && (
              <a href={`tel:${clinic.phone.replace(/[^\d+]/g, "")}`} className="flex min-h-11 items-center gap-2 rounded-full px-3 font-semibold hover:bg-mist">
                <Phone aria-hidden className="size-4.5" />
                <span className="sr-only md:not-sr-only">{clinic.phone}</span>
              </a>
            )}
            <Link href="/book" className="btn btn-main rounded-full px-5">
              Book
            </Link>
          </nav>
        </div>
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
      <footer className="mt-24 border-t border-line">
        <div className="wrap flex flex-col gap-4 py-8 text-soft sm:flex-row sm:items-end sm:justify-between">
          <address className="not-italic">
            <span className="font-semibold text-ink">{clinic.name}</span>
            {clinic.address && <span className="block">{clinic.address}</span>}
            {clinic.email && (
              <a href={`mailto:${clinic.email}`} className="inline-flex min-h-11 items-center underline underline-offset-3 hover:text-ink">
                {clinic.email}
              </a>
            )}
          </address>
          <Link href="/staff" className="inline-flex min-h-11 items-center underline underline-offset-3 hover:text-ink">
            Staff sign-in
          </Link>
        </div>
      </footer>
    </div>
  );
}
