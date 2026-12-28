import type { Difficulty, Scenario, ScenarioKind } from "@/lib/scenarios";

const DIFFICULTY_STYLE: Record<Difficulty, string> = {
  easy: "text-emerald-700 dark:text-emerald-400",
  medium: "text-amber-700 dark:text-amber-400",
  hard: "text-rose-700 dark:text-rose-400",
};

const KIND_LABEL: Record<ScenarioKind, string> = {
  clarify: "Clarify",
  debug: "Debug",
};

/** Kind and difficulty, shown the same way in the list and on the scenario page. */
export function ScenarioTags({ scenario }: { scenario: Pick<Scenario, "kind" | "difficulty"> }) {
  return (
    <span className="flex shrink-0 items-center gap-3">
      <span className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        {KIND_LABEL[scenario.kind]}
      </span>
      <span className={`text-sm font-medium capitalize ${DIFFICULTY_STYLE[scenario.difficulty]}`}>
        {scenario.difficulty}
      </span>
    </span>
  );
}
