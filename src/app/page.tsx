import Link from "next/link";
import { SCENARIOS } from "@/lib/scenarios";
import { ScenarioTags } from "./ScenarioTags";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight text-black dark:text-zinc-50">
        Cleet Code
      </h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        Each scenario is a deliberately vague ticket or bug report: the requirements
        that matter aren&apos;t in the brief. Ask a stakeholder questions to uncover
        them, then prompt a coding model to build or fix it. Hidden tests cover
        exactly the things nobody asked about.
      </p>

      <ul className="mt-10 divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {SCENARIOS.map((s) => (
          <li key={s.slug}>
            <Link
              href={`/problems/${s.slug}`}
              className="flex items-center justify-between gap-4 px-4 py-3 -outline-offset-2 hover:bg-zinc-100 dark:hover:bg-zinc-900"
            >
              <span className="font-medium text-black dark:text-zinc-50">{s.title}</span>
              <ScenarioTags scenario={s} />
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
