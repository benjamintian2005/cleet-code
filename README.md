# Cleet Code

**[cleet-code.vercel.app](https://cleet-code.vercel.app/)**

LeetCode for prompting. Each scenario is a deliberately vague ticket or bug report: the
requirements that matter aren't in the brief. Ask a stakeholder questions to uncover them,
then prompt a coding model to build or fix it. Hidden tests cover exactly the things
nobody asked about.

<img src="docs/screenshot.png" width="640" alt="A build turn on the Duplicate Order Detection scenario. Both visible tests pass, but only 2 of the 4 hidden tests do.">

*An attempt that skipped the questions: the visible tests pass, half the hidden ones don't.
The instructions, code and token count here are sample data. The results come from running
that code through the scenario's real tests.*

## How it works

1. **Ask.** You get up to 5 questions. The stakeholder is Claude Haiku 4.5, playing a
   product manager or support engineer who knows the full requirements but answers only
   the specific question you asked.
2. **Build.** You get up to 3 turns to write instructions. A second Claude Haiku 4.5 call
   turns them into a Python function.
3. **Grade.** The function runs against the scenario's tests in a throwaway
   [Vercel Sandbox](https://vercel.com/docs/vercel-sandbox). One or two tests show full
   detail. The rest only tell you how many are passing until you solve it or run out of
   turns.

Solving on turn 1, 2 or 3 is worth 100, 70 or 40 points. Going over the scenario's token
budget, counted across all questions and turns, takes off up to 20.

There are seven scenarios, from easy to hard. There are no accounts and no database, so
reloading a scenario starts it over.

## Run it locally

You need Node 20.9 or newer.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The pages load without any keys, but
asking questions and building need three things in `.env.local`:

| Variable | What it's for |
| --- | --- |
| `ANTHROPIC_API_KEY` | The stakeholder and the coding model |
| `SCORE_SIGNING_SECRET` | Signs the running token total so it can't be edited in the browser. Any long random string works, such as the output of `openssl rand -hex 32` |
| `VERCEL_OIDC_TOKEN` | Runs the generated code in Vercel Sandbox |

For the Vercel token, link the folder to a project of your own with `npx vercel link`, then
run `npx vercel env pull`, which writes the token to `.env.local`. It expires after 12
hours, so pull again if grading stops working. Then add the other two, which are listed in
`.env.example`. If a request fails, the full error is in the terminal running `npm run dev`.

Other commands:

```bash
npm run build   # production build
npm run start   # run the production build
npm run lint    # eslint
```

`CLAUDE.md` has the architecture notes, including how to add a scenario.
