import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { BookingFlow } from "@/components/booking-flow";
import { getBookable, getClinic } from "@/lib/clinic";
import { addDays, dayOf } from "@/lib/time";

export const metadata: Metadata = { title: "Book an appointment" };

export default async function BookPage({ searchParams }: PageProps<"/book">) {
  const [clinic, bookable, query] = await Promise.all([getClinic(), getBookable(), searchParams]);
  const today = dayOf(new Date(), clinic.timezone);
  const pick = (key: string) => (typeof query[key] === "string" ? query[key] : null);
  const start = pick("start");
  return (
    <div className="wrap pt-10">
      <h1 className="text-4xl tracking-tight">Book an appointment</h1>
      {bookable.services.length === 0 ? (
        <p className="mt-6 text-lg">Online booking isn&apos;t open yet. Please contact the clinic.</p>
      ) : (
        <BookingFlow
          {...bookable}
          clinic={clinic}
          today={today}
          firstRequest={randomUUID()}
          lastDay={addDays(today, clinic.max_advance_days)}
          initial={{ service: pick("service"), dentist: pick("dentist"), start: start && !Number.isNaN(Date.parse(start)) ? start : null }}
        />
      )}
    </div>
  );
}
