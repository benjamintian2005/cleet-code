"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MAX_TURNS, MAX_QUESTIONS } from "@/lib/grading";

interface CaseResult {
  label: string;
  pass: boolean;
  reason: string;
}

interface Usage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

interface ScoreBreakdown {
  turnBase: number;
  tokenPenalty: number;
  score: number;
}

interface TurnResult {
  code: string;
  rawResponse: string;
  visibleResults: CaseResult[];
  hidden: { passed: number; total: number; results?: CaseResult[] };
  usage: Usage;
  cumulativeTokens: number;
  tokenBudget: number;
  turnNumber: number;
  maxTurns: number;
  solved: boolean;
  outOfTurns: boolean;
  score: number;
  scoreBreakdown?: ScoreBreakdown;
}

interface AskResult {
  answer: string;
  cumulativeTokens: number;
}

interface ConversationMessage {
  role: "user" | "assistant";
  content: string;
}

// The longest message each route accepts (see requestSchema in api/ask and api/grade).
const MAX_QUESTION_CHARS = 2000;
const MAX_BUILD_CHARS = 6000;

const LABEL = "text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400";
const HEADING = `${LABEL} font-semibold`;
const META = "font-mono text-xs text-zinc-500 dark:text-zinc-400";
const PANEL = "rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950";
// 16px on phones: iOS Safari zooms the page when a smaller field gets focus.
const TEXTAREA =
  "w-full rounded-lg border border-zinc-300 bg-white p-3 text-base sm:text-sm text-black placeholder:text-zinc-500 read-only:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-400";
const PRIMARY_BUTTON =
  "cursor-pointer rounded-full bg-black px-5 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:pointer-events-none disabled:opacity-40 dark:bg-white dark:text-black dark:hover:bg-zinc-200";
const SECONDARY_BUTTON =
  "cursor-pointer rounded-full border border-zinc-300 px-5 py-2 text-sm font-medium text-black hover:bg-zinc-100 disabled:pointer-events-none disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-50 dark:hover:bg-zinc-900";

async function postJson<T>(url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Couldn't reach the server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (res.ok && data) return data;
  // Timeouts and crashes come back from the host as an HTML page, not as JSON.
  throw new Error(
    data?.error ??
      (res.status === 504
        ? "The server took too long to respond. Try again."
        : `Something went wrong on the server (status ${res.status}). Try again.`),
  );
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : "Something went wrong. Try again.";
}

function ErrorMessage({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="mt-3 text-sm text-rose-700 dark:text-rose-400">
      {children}
    </p>
  );
}

function ResultList({ results }: { results: CaseResult[] }) {
  return (
    <ul className="mt-2 space-y-2">
      {results.map((r, i) => (
        <li
          key={i}
          className={`rounded-lg border p-3 text-sm ${
            r.pass
              ? "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30"
              : "border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30"
          }`}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <span className={`font-medium ${r.pass ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}`}>
              {r.pass ? "Pass" : "Fail"}
            </span>
            <span className="min-w-0 font-mono text-xs text-zinc-600 dark:text-zinc-400">{r.label}</span>
          </div>
          {!r.pass && <div className="mt-1 whitespace-pre-wrap text-rose-700 dark:text-rose-400">{r.reason}</div>}
        </li>
      ))}
    </ul>
  );
}

function buildSeedText(qaMessages: ConversationMessage[]): string {
  if (qaMessages.length === 0) return "";
  let text = "Clarifications gathered before implementing:\n\n";
  for (let i = 0; i < qaMessages.length; i += 2) {
    text += `Q: ${qaMessages[i].content}\nA: ${qaMessages[i + 1]?.content ?? ""}\n\n`;
  }
  return text;
}

export function ScenarioRunner({ slug }: { slug: string }) {
  // A new key remounts Attempt, which clears everything about the previous one.
  const [attempt, setAttempt] = useState(1);
  return (
    <Attempt
      key={attempt}
      slug={slug}
      onRestart={() => {
        setAttempt(attempt + 1);
        window.scrollTo(0, 0);
      }}
    />
  );
}

function Attempt({ slug, onRestart }: { slug: string; onRestart: () => void }) {
  const [phase, setPhase] = useState<"questions" | "building">("questions");
  const [cumulativeTokens, setCumulativeTokens] = useState(0);
  // Server-signed running total: the number above is just for display; this opaque
  // token is what actually carries forward and gets verified server-side, so the
  // score can't be manipulated by editing cumulativeTokens client-side.
  const [tokenAcc, setTokenAcc] = useState<string | undefined>(undefined);

  const [qaMessages, setQaMessages] = useState<ConversationMessage[]>([]);
  const [qaInput, setQaInput] = useState("");
  const [qaRunning, setQaRunning] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);
  const questionsAsked = qaMessages.length / 2;

  const [buildConversation, setBuildConversation] = useState<ConversationMessage[]>([]);
  const [buildTurns, setBuildTurns] = useState<TurnResult[]>([]);
  const [buildInput, setBuildInput] = useState("");
  const [buildRunning, setBuildRunning] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);

  const lastBuildTurn = buildTurns[buildTurns.length - 1];
  const finished = lastBuildTurn ? lastBuildTurn.solved || lastBuildTurn.outOfTurns : false;
  const nextTurnNumber = buildTurns.length + 1;

  // The first build message carries the Q&A along, so that counts toward its length.
  const seed = buildConversation.length === 0 ? buildSeedText(qaMessages) : "";
  const buildCharsOver = seed.length + buildInput.length - MAX_BUILD_CHARS;
  const questionCharsOver = qaInput.length - MAX_QUESTION_CHARS;

  // The pressed button is disabled or gone once a request finishes, so put keyboard
  // focus on whatever comes next.
  const questionRef = useRef<HTMLTextAreaElement>(null);
  const startBuildingRef = useRef<HTMLButtonElement>(null);
  const buildRef = useRef<HTMLTextAreaElement>(null);
  const latestTurnRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (questionsAsked > 0) (questionRef.current ?? startBuildingRef.current)?.focus();
  }, [questionsAsked]);

  useEffect(() => {
    if (phase === "building") buildRef.current?.focus();
  }, [phase]);

  useEffect(() => {
    if (qaError) questionRef.current?.focus();
  }, [qaError]);

  useEffect(() => {
    if (buildError) buildRef.current?.focus();
  }, [buildError]);

  useEffect(() => {
    if (buildTurns.length === 0) return;
    // Results are added above the form, so bring the top of the new turn into view.
    latestTurnRef.current?.focus({ preventScroll: true });
    latestTurnRef.current?.scrollIntoView({ block: "start" });
  }, [buildTurns.length]);

  async function askQuestion() {
    setQaRunning(true);
    setQaError(null);
    const next: ConversationMessage[] = [...qaMessages, { role: "user", content: qaInput }];
    try {
      const data = await postJson<AskResult & { cumulativeTokensToken: string }>("/api/ask", {
        slug,
        messages: next,
        cumulativeTokensToken: tokenAcc,
      });
      setQaMessages([...next, { role: "assistant", content: data.answer }]);
      setCumulativeTokens(data.cumulativeTokens);
      setTokenAcc(data.cumulativeTokensToken);
      setQaInput("");
    } catch (err) {
      setQaError(messageOf(err));
    } finally {
      setQaRunning(false);
    }
  }

  async function submitBuild() {
    setBuildRunning(true);
    setBuildError(null);
    const nextConversation: ConversationMessage[] = [
      ...buildConversation,
      { role: "user", content: `${seed}${buildInput}` },
    ];
    try {
      const data = await postJson<TurnResult & { cumulativeTokensToken: string }>("/api/grade", {
        slug,
        messages: nextConversation,
        cumulativeTokensToken: tokenAcc,
      });
      setBuildConversation([...nextConversation, { role: "assistant", content: data.rawResponse }]);
      setBuildTurns([...buildTurns, data]);
      setCumulativeTokens(data.cumulativeTokens);
      setTokenAcc(data.cumulativeTokensToken);
      setBuildInput("");
    } catch (err) {
      setBuildError(messageOf(err));
    } finally {
      setBuildRunning(false);
    }
  }

  if (phase === "questions") {
    return (
      <div className="mt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className={HEADING}>
            Questions ({questionsAsked}/{MAX_QUESTIONS})
          </h2>
          <span className={META}>{cumulativeTokens} tokens so far</span>
        </div>

        <ul aria-live="polite" className="mt-3 space-y-3 empty:hidden">
          {Array.from({ length: questionsAsked }).map((_, i) => (
            <li key={i} className={`${PANEL} text-sm`}>
              <div className={LABEL}>You asked</div>
              <div className="mt-1 whitespace-pre-wrap text-zinc-800 dark:text-zinc-200">{qaMessages[i * 2].content}</div>
              <div className={`mt-2 ${LABEL}`}>Answer</div>
              <div className="mt-1 whitespace-pre-wrap text-zinc-600 dark:text-zinc-400">{qaMessages[i * 2 + 1].content}</div>
            </li>
          ))}
        </ul>

        {questionsAsked < MAX_QUESTIONS && (
          <div className="mt-4">
            <textarea
              ref={questionRef}
              aria-label="Question for the stakeholder"
              value={qaInput}
              onChange={(e) => setQaInput(e.target.value)}
              readOnly={qaRunning}
              rows={2}
              placeholder="Ask the stakeholder something specific…"
              className={TEXTAREA}
            />
            <button
              onClick={askQuestion}
              disabled={qaRunning || qaInput.trim().length === 0 || questionCharsOver > 0}
              className={`mt-2 ${PRIMARY_BUTTON}`}
            >
              {qaRunning ? "Asking…" : "Ask"}
            </button>
            {questionCharsOver > 0 && (
              <ErrorMessage>
                Questions can be up to {MAX_QUESTION_CHARS} characters. This one is {questionCharsOver} over.
              </ErrorMessage>
            )}
            {qaError && <ErrorMessage>{qaError}</ErrorMessage>}
          </div>
        )}

        <button
          ref={startBuildingRef}
          onClick={() => setPhase("building")}
          disabled={qaRunning}
          className={`mt-4 block ${SECONDARY_BUTTON}`}
        >
          {questionsAsked === 0 ? "Skip questions, start building" : `Done asking, start building (${questionsAsked} asked)`}
        </button>
      </div>
    );
  }

  return (
    <div className="mt-6">
      {qaMessages.length > 0 && (
        <details className={`mb-6 ${PANEL} text-sm`}>
          <summary className={`cursor-pointer ${HEADING}`}>
            Your {questionsAsked} question{questionsAsked === 1 ? "" : "s"}
          </summary>
          <ul className="mt-2 space-y-2">
            {Array.from({ length: questionsAsked }).map((_, i) => (
              <li key={i}>
                <div className="whitespace-pre-wrap text-zinc-800 dark:text-zinc-200">Q: {qaMessages[i * 2].content}</div>
                <div className="whitespace-pre-wrap text-zinc-600 dark:text-zinc-400">A: {qaMessages[i * 2 + 1].content}</div>
              </li>
            ))}
          </ul>
        </details>
      )}

      {buildTurns.map((turn, i) => (
        <section key={i} className="mb-6 border-b border-zinc-200 pb-6 dark:border-zinc-800">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2
              ref={i === buildTurns.length - 1 ? latestTurnRef : undefined}
              tabIndex={-1}
              className={`scroll-mt-6 outline-none ${HEADING}`}
            >
              Build turn {turn.turnNumber} / {turn.maxTurns}
            </h2>
            <span className={META}>
              {turn.usage.totalTokens} tokens this turn · {turn.cumulativeTokens}/{turn.tokenBudget} budget
            </span>
          </div>

          <h3 className={LABEL}>Your message</h3>
          <pre className={`mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap font-mono text-xs text-zinc-700 dark:text-zinc-300 ${PANEL}`}>
            {buildConversation[i * 2].content}
          </pre>

          <h3 className={`mt-3 ${LABEL}`}>Code it produced</h3>
          <pre className={`mt-1 overflow-x-auto text-sm text-zinc-800 dark:text-zinc-200 ${PANEL}`}>
            <code className="font-mono">{turn.code}</code>
          </pre>

          <h3 className={`mt-3 ${LABEL}`}>Visible tests</h3>
          <ResultList results={turn.visibleResults} />

          <h3 className={`mt-3 ${LABEL}`}>Hidden tests</h3>
          {turn.hidden.results ? (
            <ResultList results={turn.hidden.results} />
          ) : (
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              {turn.hidden.passed}/{turn.hidden.total} passing; details hidden until you solve it or run out of turns.
            </p>
          )}

          {turn.solved && turn.scoreBreakdown && (
            <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-400">
              <div>
                <span className="font-semibold">Solved on build turn {turn.turnNumber}.</span> Score: {turn.score}/100
              </div>
              <div className="mt-1 text-sm">
                {turn.scoreBreakdown.turnBase} for solving on turn {turn.turnNumber}
                {turn.scoreBreakdown.tokenPenalty > 0 && (
                  <>, minus {turn.scoreBreakdown.tokenPenalty} for using {turn.cumulativeTokens} tokens (budget {turn.tokenBudget})</>
                )}
              </div>
            </div>
          )}
          {turn.outOfTurns && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-4 text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-400">
              <div>
                <span className="font-semibold">Out of turns.</span> Score: 0/100
              </div>
              <div className="mt-1 text-sm">
                The hidden tests are shown above. {turn.cumulativeTokens} tokens used (budget {turn.tokenBudget}).
              </div>
            </div>
          )}
        </section>
      ))}

      {finished ? (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <button onClick={onRestart} className={SECONDARY_BUTTON}>
            Try this scenario again
          </button>
          <Link href="/" className="text-sm text-zinc-600 underline dark:text-zinc-400">
            All scenarios
          </Link>
        </div>
      ) : (
        <>
          <label htmlFor="build-prompt" className="block text-sm font-medium text-zinc-600 dark:text-zinc-400">
            {buildTurns.length === 0 ? "Build instructions" : `Follow-up (turn ${nextTurnNumber} of ${MAX_TURNS})`}
          </label>
          {buildTurns.length === 0 && qaMessages.length > 0 && (
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Your questions and answers are included automatically. Just write what you want built.
            </p>
          )}
          <textarea
            ref={buildRef}
            id="build-prompt"
            value={buildInput}
            onChange={(e) => setBuildInput(e.target.value)}
            readOnly={buildRunning}
            rows={buildTurns.length === 0 ? 8 : 6}
            placeholder={buildTurns.length === 0 ? "Describe what the code should do…" : "Tell it what to fix…"}
            className={`mt-2 font-mono ${TEXTAREA}`}
          />

          <button
            onClick={submitBuild}
            disabled={buildRunning || buildInput.trim().length === 0 || buildCharsOver > 0}
            className={`mt-3 ${PRIMARY_BUTTON}`}
          >
            {buildRunning ? "Generating and testing…" : buildTurns.length === 0 ? "Submit" : "Send follow-up"}
          </button>

          {buildRunning && (
            <p role="status" className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
              The model writes the code, then the tests run in a sandbox. This can take up to a minute.
            </p>
          )}
          {buildCharsOver > 0 && (
            <ErrorMessage>
              Build messages can be up to {MAX_BUILD_CHARS} characters
              {seed && ", including your questions and answers"}. This one is {buildCharsOver} over.
            </ErrorMessage>
          )}
          {buildError && <ErrorMessage>{buildError}</ErrorMessage>}
        </>
      )}
    </div>
  );
}
