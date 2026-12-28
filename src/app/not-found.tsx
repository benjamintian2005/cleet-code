import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight text-black dark:text-zinc-50">Page not found</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">There is no page or scenario at this address.</p>
      <Link href="/" className="mt-6 inline-block text-sm text-zinc-600 underline dark:text-zinc-400">
        See all scenarios
      </Link>
    </main>
  );
}
