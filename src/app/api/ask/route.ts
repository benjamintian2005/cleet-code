import { anthropic } from "@ai-sdk/anthropic";
import { generateText } from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getScenario, personaPromptFor, leakFraction, LEAK_FRACTION_THRESHOLD } from "@/lib/scenarios";
import { MAX_QUESTIONS } from "@/lib/grading";
import { isRateLimited, clientKey } from "@/lib/rate-limit";
import { signTokenTotal, verifyTokenTotal } from "@/lib/token-integrity";

export const maxDuration = 30;

const PERSONA_MODEL = anthropic("claude-haiku-4-5-20251001");

const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(2000),
});

const requestSchema = z.object({
  slug: z.string(),
  messages: z.array(messageSchema).min(1).max(2 * MAX_QUESTIONS - 1),
  cumulativeTokensToken: z.string().max(200).optional(),
});

export async function POST(request: Request) {
  if (isRateLimited(`ask:${clientKey(request)}`, 12)) {
    return NextResponse.json({ error: "Too many requests, wait a minute and try again." }, { status: 429 });
  }

  const body = await request.json();
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const { slug, messages, cumulativeTokensToken } = parsed.data;
  const priorTokens = verifyTokenTotal(cumulativeTokensToken);

  if (messages[messages.length - 1].role !== "user") {
    return NextResponse.json({ error: "Conversation must end with a user turn." }, { status: 400 });
  }
  const questionNumber = messages.filter((m) => m.role === "user").length;
  if (questionNumber > MAX_QUESTIONS) {
    return NextResponse.json({ error: `Max ${MAX_QUESTIONS} questions exceeded.` }, { status: 400 });
  }

  const scenario = getScenario(slug);
  if (!scenario) {
    return NextResponse.json({ error: "Unknown scenario." }, { status: 404 });
  }

  try {
    const result = await generateText({
      model: PERSONA_MODEL,
      system: personaPromptFor(scenario),
      messages,
      temperature: 0.6,
      maxOutputTokens: 150,
    });

    const fraction = leakFraction(scenario.hiddenContext, result.text);
    const answer =
      fraction >= LEAK_FRACTION_THRESHOLD
        ? "That's a lot to cover at once. Ask me about one specific thing and I'll give you a straight answer."
        : result.text;

    const usage = {
      inputTokens: result.usage.inputTokens ?? 0,
      outputTokens: result.usage.outputTokens ?? 0,
      totalTokens: result.usage.totalTokens ?? 0,
    };
    const cumulativeTokens = priorTokens + usage.totalTokens;

    return NextResponse.json({
      answer,
      usage,
      cumulativeTokens,
      cumulativeTokensToken: signTokenTotal(cumulativeTokens),
      questionNumber,
      maxQuestions: MAX_QUESTIONS,
    });
  } catch (err) {
    // The provider's own message is for the logs; it means nothing to a solver.
    console.error("Persona reply failed:", err);
    return NextResponse.json(
      { error: "The stakeholder couldn't answer just now. That question didn't count, so try again." },
      { status: 502 },
    );
  }
}
