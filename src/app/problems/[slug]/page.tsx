import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MAX_QUESTIONS, MAX_TURNS, SCORE_BY_TURN } from "@/lib/grading";
import { SCENARIOS, getScenario } from "@/lib/scenarios";
import { ScenarioTags } from "../../ScenarioTags";
import { ScenarioRunner } from "./ScenarioRunner";

// Every scenario is known at build time, so any other slug is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return SCENARIOS.map(({ slug }) => ({ slug }));
}

/** The first paragraph of the briefing, on one line. */
function summaryOf(briefing: string): string {
  return briefing.split("\n\n")[0].replace(/\s*\n\s*/g, " ");
}

export async function generateMetadata(
  { params }: PageProps<"/problems/[slug]">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const scenario = getScenario((await params).slug);
  if (!scenario) return {};
  const title = `${scenario.title} | Cleet Code`;
  const description = summaryOf(scenario.briefing);
  // Setting openGraph or twitter replaces the layout's whole object, so pass its preview image along.
  const { openGraph, twitter } = await parent;
  return {
    title: scenario.title,
    description,
    openGraph: { title, description, siteName: "Cleet Code", type: "website", images: openGraph?.images },
    twitter: { card: "summary_large_image", title, description, images: twitter?.images },
  };
}

/**
 * Briefings are hard-wrapped in scenarios.ts. Rejoin the prose lines so they wrap to
 * the screen, and keep the line breaks only in the function signature.
 */
function Briefing({ text }: { text: string }) {
  return (
    <div className="mt-4 space-y-4 text-zinc-700 dark:text-zinc-300">
      {text.split("\n\n").map((block, i) =>
        block.startsWith("def ") ? (
          <pre
            key={i}
            className="overflow-x-auto rounded-lg border border-zinc-200 bg-white p-3 text-sm text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
          >
            <code className="font-mono">{block}</code>
          </pre>
        ) : (
          <p key={i}>
            {block
              .replace(/\s*\n\s*/g, " ")
              .split("`")
              .map((part, j) =>
                j % 2 === 1 ? (
                  <code key={j} className="font-mono text-[0.9em]">
                    {part}
                  </code>
                ) : (
                  part
                ),
              )}
          </p>
        ),
      )}
    </div>
  );
}

export default async function ScenarioPage({ params }: PageProps<"/problems/[slug]">) {
  const { slug } = await params;
  const scenario = getScenario(slug);
  if (!scenario) notFound();

  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-16">
      <Link href="/" className="text-sm text-zinc-500 hover:underline dark:text-zinc-400">
        ← All scenarios
      </Link>

      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-black dark:text-zinc-50">
        {scenario.title}
      </h1>
      <div className="mt-1">
        <ScenarioTags scenario={scenario} />
      </div>

      <Briefing text={scenario.briefing} />

      {scenario.brokenCode && (
        <div className="mt-4">
          <h2 className="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Current implementation</h2>
          <pre className="mt-1 overflow-x-auto rounded-lg border border-zinc-200 bg-white p-3 text-sm text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
            <code className="font-mono">{scenario.brokenCode}</code>
          </pre>
        </div>
      )}

      <p className="mt-4 text-sm text-zinc-500 dark:text-zinc-400">
        You get up to {MAX_QUESTIONS} questions and then up to {MAX_TURNS} build turns. Only
        one or two example tests show full detail; the rest only tell you how many are
        passing, so the questions you ask are what actually move your score. Solving it on
        turn 1, 2 or 3 is worth {SCORE_BY_TURN[1]}, {SCORE_BY_TURN[2]} or {SCORE_BY_TURN[3]} points,
        minus up to 20 for going over the scenario&apos;s token budget.
      </p>

      <ScenarioRunner slug={scenario.slug} />
    </main>
  );
}
