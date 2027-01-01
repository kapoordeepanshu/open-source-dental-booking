"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/types";

/** A button that runs one change. With `confirm`, it asks once before running. */
export function ActionButton({ action, children, confirm, className = "btn", label }: { action: () => Promise<ActionResult>; children: React.ReactNode; confirm?: string; className?: string; label?: string }) {
  const [pending, begin] = useTransition();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string>();
  const run = () => begin(async () => { const result = await action(); setError(result.error); setAsking(false); });
  return (
    <div>
      {asking ? (
        <div role="group" aria-label={confirm} className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{confirm}</span>
          <button type="button" autoFocus className="btn btn-bad" disabled={pending} onClick={run}>Yes</button>
          <button type="button" className="btn" disabled={pending} onClick={() => setAsking(false)}>No</button>
        </div>
      ) : (
        <button type="button" className={className} aria-label={label} disabled={pending} onClick={confirm ? () => setAsking(true) : run}>{children}</button>
      )}
      {error && <p role="alert" className="mt-1.5 max-w-xs text-sm font-medium text-bad">{error}</p>}
    </div>
  );
}
