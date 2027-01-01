"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="wrap max-w-2xl py-20">
      <h1 className="text-4xl tracking-tight">This page didn&apos;t load</h1>
      <p className="mt-4 text-lg">The problem is on our side. Nothing you booked has changed.</p>
      <button type="button" className="btn btn-main mt-7" onClick={reset}>Try again</button>
    </main>
  );
}
