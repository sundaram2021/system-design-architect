# System Design Architect

Turn a short system description into a reviewed architecture plan and an interactive diagram. Answer any follow-up questions, inspect the review and any research, then approve the plan. Drag components to refine the layout and export the diagram as a PNG.

## Quick start

Use Node.js 22 or later and npm.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). ChatGPT sign-in needs no manual client ID, callback URL, site address or secret. To use live web research, optionally set `EXA_API_KEY` in `.env.local`. Exa is billed separately.

1. Choose **Continue with ChatGPT** and read the consent notice. This app uses the third-party [OpenCore SDK](https://loginwithchatgpt.dev/docs/concepts/security) and the same Codex device flow as [ChessGPT](https://github.com/sundaram2021/chess-gpt).
2. Select **Copy** next to the one-time code. If the browser blocks clipboard access, use its Copy command on the selected text. Enter the code only at **auth.openai.com**. Keep the app tab open and never share the code.
3. OpenAI may display **Codex CLI**. Only approve a deployment you trust. The server can list models and make requests using your account’s Codex allowance. Device login may need to be enabled in ChatGPT security settings.
4. Pick a model in the top bar. Start with your own idea or choose a starter to fill the input. Nothing is sent until you submit.
5. Review the proposed components and flows. Select **Approve & Generate Diagram** to render the design. On phones, use the panel button in the top bar to return to the chat.

## Models and usage

The catalog comes from the connected account. The app keeps provider ordering, hides unavailable entries and removes duplicate IDs. It starts with the first visible model. A new model appears when the provider exposes it through this catalog. There is no hardcoded model list or developer API key fallback.

- Search by name or ID in longer lists. Use the arrow keys and Enter to select a model, or Escape to dismiss the picker.
- The app checks for updates on sign-in, every five minutes while visible, and when returning to the tab or opening the picker after a minute. The refresh button fetches immediately. Concurrent refreshes share one request.
- A temporary refresh failure keeps the last usable list. If a successful refresh removes your selection, choose a replacement before continuing. The server checks selections against the account’s signed session.
- All agents in one request use the same model. Each model call can consume quota, including validation, revisions and retries. Account eligibility, available models and limits depend on the provider and workspace. The SDK integration is separate from [OpenAI’s partner website sign-in](https://developers.openai.com/siwc/website).

## Workflow

The architect coordinates specialist tasks with LangChain runnables and the OpenAI Responses SDK. A clear request can go straight to a draft and independent review. For missing requirements the architect can ask up to two questions for a new design or one for a follow-up. Both the architect and reviewer see the original choices so answers like “All of the above” keep their meaning.

When the selected model advertises low reasoning effort, the app requests it for the initial decision, research summaries and layout proposal. Drafting after research, revisions, independent review and final diagram checks use the SDK default. The app keeps your chosen model throughout the turn.

```mermaid
flowchart TD
  U[Requirements] --> A[Architect]
  A -->|Missing details| U
  A -->|Up to three topics| R[Parallel researchers]
  R -->|Findings| A
  A -->|Draft| V[Reviewer]
  V -->|One revision| A
  V -->|Reviewed plan| P[User approval]
  P --> D[Diagram specialist]
  D -->|Proposed rows| F[Architect final review]
  V -->|Review feedback| F
  F --> C[Interactive diagram and explanation]
```

The optional search tool has a six-second timeout. When search fails or its results are invalid, researchers use model knowledge without citing those results. The reviewer can request one revision. A second rejection leaves the feedback available for refinement. An invalid review cannot approve a plan.

### Zod validation

Agent and tool boundaries use Zod schemas and inferred TypeScript types. The model wrapper requires an output schema for every call, including repair attempts. JSON is untrusted until it passes validation.

| Boundary | Checks |
| --- | --- |
| [Design workflow](app/lib/schemas/workflow.ts) | Requests, model selections, catalog responses, prompts and streamed progress events |
| [Agents](app/lib/schemas/agent-responses.ts) | Architect decisions, researcher inputs and findings, reviewer reports, proposed rows and final layouts |
| [Search](app/lib/services/exa-service.ts) | Search arguments, provider request and response, HTTP or HTTPS source links and returned snippets |
| [Plans](app/lib/schemas/message.ts) | Components, unique IDs, allowed types, connections and data flow references |
| [Canvas](app/lib/schemas/canvas.ts) | Node positions, unique IDs and edge endpoints |

The orchestrator checks that each approved component appears exactly once. Invalid specialist rows are discarded so the orchestrator can rebuild them from the plan. A final layout that still fails validation never replaces a working diagram.

## Failure recovery

- **Temporary failures.** A catalog request, design turn or diagram request can retry up to twice across its model calls. A turn shares the budget across parallel agents. Backoff includes jitter and respects short `Retry-After` delays. Network failures before a response and HTTP 408, 500, 502, 503 and 504 are eligible.
- **No automatic replay.** Sign-in, token exchange, cancellation, permission errors, quota limits and interrupted generation streams are excluded. Retry delays above four seconds are left for manual recovery. A completed but malformed model answer can trigger one schema repair attempt.
- **Retry request** and **Retry diagram** pick up from the latest completed step received by this tab. For example, a dropped review can reuse the research and draft. A dropped diagram can reuse the layout. Partial model responses never count as completed work. The chat and canvas update only after a complete result. **Stop** cancels pending work. An already processed call may still consume quota.
- **Recovery across workers.** Each checkpoint is encrypted, expires after 30 minutes and is tied to the tab session, model and exact request. The tab keeps it only in memory while work is pending or retryable. Switching models or signing in again starts a fresh run. A missing, invalid or expired checkpoint also starts over. Snapshots above 256 KiB are skipped.
- **Slow responses.** The browser requests a stream for both design and canvas. The server sends a blank line immediately after validating access and every eight seconds during generation. A model call times out after 45 seconds without a provider event or 120 seconds total. Proxies should pass through streaming responses without buffering.
- **Reconnect** restores access after session expiry while the design stays in the open tab. The profile button contains **Sign out**. Refreshing the page, closing it or signing out clears the design. Browsers control reload warnings and may suppress them on mobile.

## Deployment and privacy

```sh
npm run build
npm start
```

- Use the package scripts. They generate a private `.chatgpt-session-key` shared by the server functions of that build. Never serve it publicly or commit it. A new build invalidates prior sessions unless you supply a stable random `LWC_SECRET` unique to this app.
- Serve over HTTPS and preserve the original host and origin headers. Local development also supports HTTP on loopback. Design and canvas routes request a 180-second function limit and use a 155-second work deadline. Hosting limits can end requests sooner.
- The tab holds the design and an encrypted session ticket in memory. A separate HttpOnly cookie binds the ticket to the browser. Sessions last up to eight hours. There is no database, saved design history or browser storage for your work.
- Prompts pass through the app server. Model calls set `store: false`. Providers have their own data policies. Keep request bodies, codes, cookies and authorization headers out of logs. Leave LangSmith tracing disabled.
- Review the provider’s terms before public deployment. The SDK rate limit is per worker. Use hosting-level limits to coordinate traffic across instances.

## Checks

```sh
npx tsc --noEmit
npm run lint
npm run build
npm test
```

Integration tests alternate requests between two production servers with simulated OpenAI and Exa responses. They cover consent, session renewal and isolation, model discovery, agent handoffs, malformed output, interrupted streams, keepalives, cross-worker recovery, checkpoint isolation and retry limits. Live account eligibility, quota accounting and provider latency need separate verification.
