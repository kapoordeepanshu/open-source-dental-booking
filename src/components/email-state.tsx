import { Check, CheckCheck, CircleAlert, Clock, FileText } from "lucide-react";
import type { EmailStatus } from "@/lib/types";

const STATES = {
  queued: { label: "Waiting to send", look: "text-soft", Icon: Clock },
  sending: { label: "Sending", look: "text-soft", Icon: Clock },
  sent: { label: "Sent", look: "text-ink", Icon: Check },
  delivered: { label: "Delivered", look: "text-good", Icon: CheckCheck },
  bounced: { label: "Not delivered", look: "text-bad", Icon: CircleAlert },
  failed: { label: "Failed", look: "text-bad", Icon: CircleAlert },
  logged: { label: "Not sent, email is off", look: "text-soft", Icon: FileText },
} satisfies Record<EmailStatus, unknown>;

export function EmailState({ status }: { status: EmailStatus }) {
  const { label, look, Icon } = STATES[status];
  return <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${look}`}><Icon aria-hidden className="size-4" />{label}</span>;
}
