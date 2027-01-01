import Link from "next/link";

export default function NotFound() {
  return (
    <main className="wrap max-w-2xl py-20">
      <h1 className="text-4xl tracking-tight">We can&apos;t find that page</h1>
      <p className="mt-4 text-lg">If you followed a link from an email, make sure you copied all of it. Long links sometimes get cut in half.</p>
      <Link href="/" className="btn btn-main mt-7">Go to the home page</Link>
    </main>
  );
}
