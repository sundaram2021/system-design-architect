# System Design Architect

Describe a system, answer follow-up questions and review the proposed architecture. Approve the plan to generate an interactive diagram with draggable components and PNG export.

## Run locally

Use Node.js 22 or later and npm.

```sh
npm ci
# Optionally add EXA_API_KEY to .env.local for live research.
npm run dev
```

### ChatGPT sign-in

1. Choose **Continue with ChatGPT**. Read the consent notice before requesting a code. Only connect to a deployment you trust.
2. Open the approval page and enter the one-time code **only on auth.openai.com**. Never share it. Keep the app tab open. Some accounts require enabling device code login in ChatGPT security settings.
3. Choose a model. The app starts with the first visible model returned for your account. The list refreshes on sign-in, when you return after a minute, every five minutes while visible, and on demand. New models appear when the provider exposes them in this catalog.

This follows [ChessGPT](https://github.com/sundaram2021/chess-gpt) and uses the third-party [OpenCore SDK](https://loginwithchatgpt.dev/docs/concepts/security) with the public Codex device flow. OpenAI may show **Codex CLI** when you approve. You authorize this server to list models and make requests using your account’s Codex allowance. This grant has no per-request spending limit. Each model call can consume quota, including retries. The app has no developer API key fallback.

This integration is separate from OpenAI’s [partner website sign-in](https://developers.openai.com/siwc/website). Availability depends on the account, workspace policies and continued compatibility with the SDK. Check provider terms and usage controls before a public rollout.

### Session and deployment

- No OAuth client configuration, callback URL, site address or manual key is required. Use the package scripts for development and builds. A build generates a private `.chatgpt-session-key` for the server functions. Keep it out of source control and public assets. A new build ends previous sessions unless you supply a stable, random `LWC_SECRET` unique to this app.
- Serve over HTTPS with the original host and origin headers preserved. Local development also supports HTTP on localhost and loopback. The app verifies same-origin requests, including on Vercel previews.
- The current tab holds the work and an encrypted session ticket in memory. Requests also require a separate HttpOnly browser cookie. No account database, browser storage or saved history is used. The session lasts at most eight hours. Sign-out disconnects this app. Reloading or closing the tab clears the work. Browsers control the reload warning and may suppress it, especially on mobile.
- Prompts pass through the server. Model requests use `store: false`. Providers apply their own policies. Keep request bodies, codes, authorization headers and cookies out of logs. The SDK limits responses to 30 per minute per session per worker. Configure additional rate limits at the hosting layer for public deployments.

## Agent workflow

The orchestrator uses LangChain runnables and the OpenAI Responses SDK. All model calls in a turn use the selected account and model. An agent receives only the context needed for its task. The server streams progress to the sidebar.

```mermaid
flowchart TD
  U[Requirements] --> B[Architect]
  B -->|Questions| U
  B -->|Research tasks| A[Researchers]
  A -->|Findings| B
  B -->|Draft| D[Reviewer]
  D -->|Changes| B
  D -->|Approved plan| P[User review]
  P -->|Approve| C[Diagram specialist]
  C -->|Proposed layout| F[Architect final review]
  D -->|Review report| F
  F --> V[Diagram and explanation]
```

- **Research** — Up to three distinct topics run concurrently. Exa is optional and billed separately. With no Exa key or unavailable search, the researcher works from the model's knowledge and returns no source links.
- **Validation** — The reviewer can request one revision and reviews it again. If the second review fails, the user can refine the request. A provider error or malformed review never counts as approval.
- **Final review** — After the user approves, the diagram agent proposes rows of component IDs. The architect checks those rows against the approved plan and review, then returns the final ordering and explanation. Rendering uses fixed spacing and approved connections. Invalid IDs, missing nodes or duplicates are rejected.
- **Performance** — React Flow loads when the canvas is needed. PNG code loads on export. Dragging nodes updates local canvas state. No workflow checkpoints or conversation store are used. Leave LangSmith tracing disabled.

## Checks

```sh
npx tsc --noEmit
npm run lint
npm run build
npm test
```

Tests alternate requests between two production servers with simulated OpenAI traffic. They check preview hosts, device sign-in, renewal, tab isolation, the model catalog, agent handoffs, verified graph connections and failure handling. Verify approval and usage with an eligible account before publishing.
