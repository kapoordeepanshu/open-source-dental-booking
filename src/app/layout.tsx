import type { Metadata } from "next";
import { Figtree } from "next/font/google";
import { getClinic } from "@/lib/clinic";
import "./globals.css";

const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });

// Everything depends on the clinic's live data, so nothing is built ahead of time.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const clinic = await getClinic();
  return {
    icons: "/icon.svg",
    title: { default: `${clinic.name} | Book an appointment online`, template: `%s | ${clinic.name}` },
    description: clinic.intro || `Book a dental appointment at ${clinic.name} online.`,
  };
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={figtree.variable}>
      <body>{children}</body>
    </html>
  );
}
