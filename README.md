# System Design Architect

[Open the app](https://system-design-architect.vercel.app) · [Run locally](#run-locally)

Describe a system in chat, review the proposed architecture, and turn it into an interactive diagram. Ask for changes in the same conversation, drag components into place, and export a PNG.

## Try a design

1. Choose **Continue with ChatGPT**, complete the device sign-in at [auth.openai.com](https://auth.openai.com), and pick a model.
2. Ask **“Design an order service with a Go API and PostgreSQL.”** Answer any questions, open **Review Plan**, and approve the diagram.
3. Ask **“Add Redis for order lookups. Read from PostgreSQL on a cache miss.”** Review and approve the update. The canvas shows the new cache and the revised data flow.

Follow-ups save progress between steps and retry temporary interruptions up to five times. Edits to technologies or labels keep the existing layout. If the diagram service is unavailable, the browser can draw the approved plan locally.

## Sign-in and privacy

- The third-party [OpenCore SDK](https://loginwithchatgpt.dev/docs/concepts/security) uses the Codex device flow. OpenAI may show **Codex CLI**. Only authorize a deployment you trust. Model requests use your ChatGPT account’s Codex allowance.
- This browser remembers your sign-in for up to **10 hours** using an encrypted record and an HttpOnly cookie. Use **Account → Sign out** on shared devices.
- Chat and diagrams stay in the current tab. Export your diagram before refreshing or closing the page.

## Run locally

Use Node.js 22 or later and npm.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Sign in through the app. No OpenAI API key is required.

Both settings are optional. Put them in `.env.local` for development or in your hosting provider’s server environment.

| Variable | Purpose |
| --- | --- |
| `EXA_API_KEY` | Enables live web research. Search queries go to Exa and may incur separate charges. |
| `LWC_SECRET` | Keeps sign-ins valid across deployments. Use a private random value of at least 32 characters, shared by all workers. Otherwise each build creates a new key. |

## Development

Built with Next.js, TypeScript, React Flow and Zod. The production tests run against two local workers with simulated ChatGPT and Exa responses.

```sh
npm run lint
npm run build
npm test
```

Run the browser recovery tests with `npx playwright install chromium` followed by `npm run test:browser`.
