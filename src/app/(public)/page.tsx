import { ArrowUpRight, Mail, MapPin, Phone } from "lucide-react";
import Link from "next/link";
import { HomePicker } from "@/components/home-picker";
import { RefillStory } from "@/components/refill-story";
import { getBookable, getClinic, getNextTimes, getOpeningHours } from "@/lib/clinic";
import { clinicMoment, showTime } from "@/lib/time";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default async function HomePage() {
  const [clinic, { services, dentists, links }, hours] = await Promise.all([getClinic(), getBookable(), getOpeningHours()]);
  const next = Object.fromEntries(await Promise.all(services.map(async (s) => [s.id, await getNextTimes(s.id, 4)] as const)));
  const names = new Map(services.map((s) => [s.id, s.name]));
  const clock = (time: string) => showTime(clinicMoment("2027-01-04", time, clinic.timezone), clinic);
  const open = hours.some((h) => h.spans.length > 0);

  return (
    <>
      <HomePicker services={services} next={next} clinic={clinic} />

      {dentists.length > 0 && (
        <section id="team" aria-labelledby="people" className="wrap mt-24 scroll-mt-24 sm:mt-32">
          <h2 id="people" className="text-[clamp(2.1rem,4.6vw,3.75rem)] font-extrabold tracking-[-0.035em]">
            Who you&apos;ll see
          </h2>
          <ul className="mt-8 border-t border-line sm:mt-12">
            {dentists.map((dentist) => (
              <li key={dentist.id} className="group relative grid gap-x-10 gap-y-3 border-b border-line py-8 transition-colors hover:bg-mist md:grid-cols-[1.1fr_1fr_auto] md:items-center md:px-5">
                <div>
                  <h3 className="text-[clamp(1.75rem,3.2vw,2.6rem)] font-extrabold tracking-[-0.03em]">{dentist.name}</h3>
                  <p className="mt-1 text-lg text-soft">{dentist.title}</p>
                </div>
                <div>
                  <p className="text-lg">{dentist.bio}</p>
                  <p className="mt-2 text-soft">{links.filter((l) => l.dentist_id === dentist.id).map((l) => names.get(l.service_id)).filter(Boolean).join(", ")}</p>
                </div>
                <Link href={`/book?dentist=${dentist.id}`} className="btn mt-1 min-h-12 justify-self-start rounded-full px-5 after:absolute after:inset-0 group-hover:border-mark group-hover:bg-mark group-hover:text-white md:mt-0">
                  See free times<span className="sr-only"> with {dentist.name}</span>
                  <ArrowUpRight aria-hidden className="size-5" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <RefillStory cutoff={clinic.cancel_cutoff_hours} />

      <section id="visit" aria-labelledby="find-us" className="wrap mt-24 grid scroll-mt-24 gap-12 sm:mt-32 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <h2 id="find-us" className="text-[clamp(2.1rem,4.6vw,3.75rem)] font-extrabold tracking-[-0.035em]">
            Come and see us
          </h2>
          <ul className="mt-8 space-y-2 text-xl">
            {clinic.address && (
              <li>
                <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clinic.address)}`} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center gap-3.5 hover:text-mark">
                  <MapPin aria-hidden className="size-6 shrink-0 text-mark" />
                  <span>{clinic.address}<span className="sr-only"> (opens a map in a new tab)</span></span>
                </a>
              </li>
            )}
            {clinic.phone && (
              <li>
                <a href={`tel:${clinic.phone.replace(/[^\d+]/g, "")}`} className="inline-flex min-h-12 items-center gap-3.5 hover:text-mark">
                  <Phone aria-hidden className="size-6 shrink-0 text-mark" />
                  {clinic.phone}
                </a>
              </li>
            )}
            {clinic.email && (
              <li>
                <a href={`mailto:${clinic.email}`} className="inline-flex min-h-12 items-center gap-3.5 hover:text-mark">
                  <Mail aria-hidden className="size-6 shrink-0 text-mark" />
                  <span className="break-all">{clinic.email}</span>
                </a>
              </li>
            )}
          </ul>
          <Link href="/book" className="btn btn-main btn-big mt-8">
            Book an appointment
          </Link>
        </div>
        {open && (
          <div className="rounded-3xl bg-gum-pale p-6 sm:p-8">
            <h3 className="text-2xl">Opening hours</h3>
            <dl className="mt-4">
              {hours.map(({ weekday, spans }) => (
                <div key={weekday} className="flex justify-between gap-6 border-t border-gum py-2.5">
                  <dt className="font-semibold">{DAYS[weekday]}</dt>
                  <dd className="text-right tabular-nums">{spans.length ? spans.map((s) => `${clock(s.start)} to ${clock(s.end)}`).join(", ") : "Closed"}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </section>
    </>
  );
}
