# MockPal

MockPal is a voice-first mock interview platform for software engineers. Its first track is **system design**. You have 12 minutes to design an AI support assistant for 500 companies, explain how you would keep their documents private, and defend your latency, cost and retrieval decisions.

From your dashboard, choose **Core** or **Advanced** and start a voice interview. The interviewer asks follow-up questions based on your answers. Afterward, you can inspect your score, read the transcript passages behind it, and retry a single question to compare both attempts.

![MockPal homepage with links to start practicing and explore a sample interview report](.github/assets/mockpal-home.png)

## Run the sample locally

Use Node.js 22.19 or newer and Bun 1.3.9. From the repository root, run:

```sh
bun install --frozen-lockfile
bun run build
bun run start
```

Open [MockPal on localhost](http://localhost:3000) and choose **Try the sample**, or go directly to the [sample report](http://localhost:3000/demo?review=1). The sample uses scripted answers and illustrative scores. It runs without an account, database, microphone or API keys.

## Set up live interviews

1. **Create the database.** Use a local PostgreSQL instance or a hosted database such as Neon. The migration needs permission to create the `practice` schema.
2. **Configure the app.** Copy [.env.local.example](.env.local.example) to `.env.local` in the repository root and fill in the settings below. To generate a session secret, run `node -e "console.log(require('node:crypto').randomBytes(40).toString('hex'))"`. Keep that value across restarts.
3. **Enable voice.** Install the ngrok CLI, authenticate it with your ngrok account and make sure `ngrok` is on your PATH. Use a Vapi public key that allows inline assistants. Vapi calls consume credits.
4. **Start the app.** Stop any running sample with Ctrl+C, then run the commands below. The launcher starts the web server, report worker and voice relay. It configures the HTTPS callback URL automatically.

| Setting | Purpose |
| --- | --- |
| `APP_URL` | Local browser address. Defaults to `http://localhost:3000`. |
| `DATABASE_URL` | PostgreSQL connection string for accounts, transcripts and reports. |
| `BETTER_AUTH_SECRET` | Random secret of at least 32 characters for authentication. |
| `GROQ_API_KEY` | Enables adaptive follow-ups and scored reports. `GROQ_MODEL` defaults to `openai/gpt-oss-120b`. |
| `VAPI_PUBLIC_KEY` | Enables live voice. The server uses it to create a web call. |
| `VAPI_API_KEY` | Optional private key for checking call status during cleanup. |
| `VOICE_SECONDS` / `VOICE_DAILY_SECONDS` | Default allowances are 300 seconds per call and 1,200 reserved seconds per UTC day across the database. Each attempt reserves its requested duration. |

```sh
bun run db:migrate
bun run build
bun run start
```

Open the app, create an account and select **Set up interview** on the dashboard. In the interview room, check your audio, give consent and select **Start voice interview**. Select **End** to finish early. Keep the launcher running while the worker prepares your report.

For development, `bun run dev` starts the same local services with hot reload. For written practice, `bun run start:text` starts the production build with voice disabled. With the Groq key omitted, saved practice uses prepared questions and gives you a transcript and drills.

## System design

```mermaid
flowchart LR
    B[Browser] -->|Session and interview commands| W[Next.js app]
    B <-->|WebRTC audio| V[Vapi]
    W -->|Create web call| V
    V -->|Authenticated callbacks via ngrok| R[Local voice relay]
    R --> W
    W -->|Save turns and schedule reports| P[(PostgreSQL)]
    W -->|Assess an answer| G[Groq]
    J[Node.js report worker] <--> P
    J -->|Assess completed interview| G
```

**Interview turns.** Next.js, React and TypeScript serve the dashboard, interview room and report. Better Auth uses Drizzle and PostgreSQL for account sessions. When a candidate answers, the server saves the turn with its question ID and interview version. A request key prevents duplicate submissions. For voice, Vapi handles audio and transcription. The local relay exposes only the two authenticated endpoints for conversation and call events.

**Adaptive questions.** The interview service sends the accepted answer and relevant rubric to Groq. Zod validates the response, and the service checks that the cited passage belongs to the candidate’s answer. The interview policy then chooses a follow-up from the scenario’s question bank or advances to the next objective. A failed model call falls back to a prepared question.

**Reports and scoring.** Finishing an interview freezes its evidence and schedules a report in PostgreSQL. A separate worker claims the job, calls Groq outside the database transaction and checks the evidence hash before saving the result. Interrupted jobs can be reclaimed. Each assessed objective receives a level from 0 to 3. MockPal converts their average to a score out of 100 and shows how many objectives had supporting evidence. An empty interview receives no score.

**Storage.** PostgreSQL stores each short interview as one versioned JSONB document. Relational tables hold accounts, command receipts, voice call bindings and usage counters. A due-time index lets the worker claim jobs from the interview table. Saved interviews expire after 30 days, and the worker purges expired data. Users can also delete an interview or their account from the app.

## Tests and evaluation

```sh
bun run lint
bun run typecheck
bun run test
python eval/compare.py
bun run build
bunx playwright install chromium
bun run e2e
```

The default Python evaluation uses 40 labeled examples to check follow-up decisions and evidence handling without calling a provider. To measure a live Groq model against the same cases, use `python eval/compare.py --live`. This makes provider requests and writes results to [eval/results.json](eval/results.json).

For persistence and signed-in browser tests, use a disposable **local** PostgreSQL database. Set `DATABASE_URL`, `BETTER_AUTH_SECRET`, `TEST_DB=true` and `AI_ENABLED=false` in the test shell, run the migration, and leave port 3000 free for Playwright. The [CI workflow](.github/workflows/check.yml) shows the complete setup.

## License

MockPal is licensed under the [MIT License](LICENSE).
