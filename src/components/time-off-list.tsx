import { removeTimeOffAction } from "@/app/staff/actions";
import { ActionButton } from "@/components/action-button";
import { dayOf, minutesOf, showDateTime, showShortDay, type Zone } from "@/lib/time";
import type { TimeOff } from "@/lib/types";

export function TimeOffList({ list, zone }: { list: TimeOff[]; zone: Zone }) {
  if (list.length === 0) return <p className="mt-4">Nothing planned.</p>;
  const show = (o: TimeOff) => {
    const lastMoment = new Date(Date.parse(o.ends_at) - 1);
    const wholeDays = minutesOf(o.starts_at, zone.timezone) === 0 && minutesOf(o.ends_at, zone.timezone) === 0;
    if (!wholeDays) return `${showDateTime(o.starts_at, zone)} to ${showDateTime(o.ends_at, zone)}`;
    const one = dayOf(o.starts_at, zone.timezone) === dayOf(lastMoment, zone.timezone);
    return one ? showShortDay(o.starts_at, zone) : `${showShortDay(o.starts_at, zone)} to ${showShortDay(lastMoment, zone)}`;
  };
  return (
    <ul className="mt-4 divide-y divide-line border-y border-line">
      {list.map((o) => (
        <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
          <span><span className="font-semibold">{show(o)}</span>{o.reason && <span className="block text-sm text-soft">{o.reason}</span>}</span>
          <ActionButton action={removeTimeOffAction.bind(null, o.id)} label={`Remove ${show(o)}`}>Remove</ActionButton>
        </li>
      ))}
    </ul>
  );
}
