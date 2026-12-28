# System Design Architect

Describe a system, answer follow-up questions and review the proposed architecture. Approve the plan to generate an interactive diagram with draggable components and PNG export.

## Run locally

Use Node.js 22 or later and npm.

```sh
npm ci
npm run setup:chatgpt
# Optionally add EXA_API_KEY to .env.local for live research.
npm run dev -- -H 127.0.0.1
```

### ChatGPT sign-in

1. Run the setup script once per installation. It adds a stable host identifier, the local address and a random server secret to `.env.local`. It preserves existing entries. Keep that file private.
2. Open **http://127.0.0.1:3000**. The local OpenAI callback requires the numeric loopback host. If you change the port, update `CHATGPT_ORIGIN` as well.
3. Choose **Continue with ChatGPT**, allow the sign-in window and approve plan usage with an eligible account. To reuse an issued registration on a single-user machine, set `CHATGPT_LOCAL_CLIENT_ID` from **Local sign-in details** and restart. The app never writes account identifiers to disk.
4. Pick a model. The first visible entry in OpenAI’s account catalog is the default. The order comes from OpenAI and does not guarantee release date order. The list updates on sign-in, on return to the tab after a minute, every five minutes while visible, and on manual refresh. Models appear when OpenAI exposes them to this account through this integration.

Eligible requests consume the user's ChatGPT allowance or available credits. Each model call counts, including retries. There is no developer API key fallback. Check [ChatGPT settings](https://chatgpt.com/#settings) to manage app access and limits.

### Session and deployment

- Work stays in the current tab's memory. A browser-controlled confirmation may appear on reload or close after interaction. Browsers can suppress it, especially on mobile. Refresh, sign-out and tab closure clear work.
- The sign-in window uses authorization code flow with PKCE, state and a verified OpenID Connect ID token. The tab keeps an encrypted session ticket in memory. It also requires a separate HTTP-only browser cookie. Neither alone permits generation. Access renews during active use for up to eight hours. Sign-out attempts remote revocation. Tab closure is best effort.
- The app has no database, account store or saved conversation history. The model receives the required input on each request with `store: false` and `stream: true`. External services apply their own data policies. Keep request bodies, authorization headers, cookies and OAuth callback query strings out of logs.
- **Hosted deployment requires OpenAI approval for both website sign-in and plan usage.** [Request access](https://openai.com/form/sign-in-with-chatgpt-interest/) and register `https://your-domain/auth/callback`. Use a dedicated HTTPS origin, a unique `CHATGPT_SESSION_SECRET` shared by that app's instances, the assigned `CHATGPT_CLIENT_ID`, and the approved `CHATGPT_PLAN_SCOPE`. If your client uses `client_secret_post`, set `CHATGPT_CLIENT_SECRET` on the server. Confirm that the partner grant supports the direct bearer-token catalog and Responses API contract before release. Local dynamic registration is restricted to loopback.
- [OpenAI registration guide](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) · [Account models and inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) · [Website sign-in](https://developers.openai.com/siwc/website)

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

Tests run a production server with simulated OpenAI traffic. They check OAuth, token renewal, tab isolation, the model catalog, agent handoffs, verified graph connections and failure handling. Test the hosted OAuth grant and check real plan usage before publishing.
