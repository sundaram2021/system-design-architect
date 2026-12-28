<p align="center">
  <img src="docs/media/design-void.svg" alt="Design Void" width="296">
</p>

<h1 align="center">System Design Architect</h1>

<p align="center">
  Turn a conversation with ChatGPT into an interactive system diagram.
</p>

<p align="center">
  <strong><a href="https://system-design-architect.vercel.app">Open the app</a></strong>
  &nbsp; · &nbsp; <a href="#architecture">Architecture</a>
  &nbsp; · &nbsp; <a href="#run-locally">Run locally</a>
</p>

[![In Design Void, a user designs a Go URL shortener, approves the plan, adds Redis, drags the cache node and exports a PNG.](docs/media/demo.gif)](https://system-design-architect.vercel.app)

<p align="center">
  <sub>A Go URL shortener before and after adding Redis. Recorded in the app with scripted model responses.</sub>
</p>

## Try it yourself

1. **Describe the system.** Sign in with ChatGPT, choose a model and send “Design a URL shortener in Go.”
2. **Review the plan.** Check the components, technologies and data flow. Approve the plan to draw the diagram.
3. **Make a change.** Send “Cache popular links in Redis.” in the same chat. Review the updated plan and approve it to see the new connections.

Drag nodes to refine the layout. Choose **Export Blueprint** to save a PNG before refreshing or closing the tab.

<details>
<summary><strong>Example · 10 million requests a day</strong></summary>

![Example architecture with load balancing, a stateless application, deployment automation, monitoring, a distributed cache and PostgreSQL.](docs/media/scalable-backend.webp)

</details>

## Architecture

![The browser uses Next.js routes for sign-in, design review and diagram layout. The design and canvas routes use the selected ChatGPT model. Exa provides optional web research.](docs/media/architecture.svg)

The architect drafts a plan and a second model call reviews it. Both use the model you selected. Zod validates the results before the app asks for your approval.

- **Follow-ups** resume from encrypted checkpoints and retry temporary failures up to five times.
- **Layout** stays in place when you change labels or technologies. If the layout service is unavailable, the browser can draw the approved plan locally.

## Run locally

Use **Node.js 22+** and npm.

```sh
git clone https://github.com/sundaram2021/system-design-architect.git
cd system-design-architect
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000) and choose **Continue with ChatGPT**. No OpenAI API key is required.

<details>
<summary><strong>Sign-in and data</strong></summary>

The third-party [OpenCore SDK](https://loginwithchatgpt.dev/docs/concepts/security) uses the Codex device flow. Enter the code only at [auth.openai.com](https://auth.openai.com). OpenAI may show **Codex CLI**. Only authorize a deployment you trust. Requests use your account’s Codex allowance.

This browser remembers your sign-in for up to 10 hours using an encrypted record and an HttpOnly cookie. Chat and diagrams stay in the current tab. On shared devices, use **Account → Sign out**.

</details>

<details>
<summary><strong>Optional configuration</strong></summary>

Set these in `.env.local` or your host’s server environment.

| Variable | Purpose |
| --- | --- |
| `EXA_API_KEY` | Enables web research. Queries go to Exa and may incur separate charges. |
| `LWC_SECRET` | Keeps sessions valid across deployments. Share a private random value of at least 32 characters across workers. Otherwise each build generates a fresh key. |

</details>

<details>
<summary><strong>Run the tests</strong></summary>

The integration suite runs two local workers with simulated ChatGPT and Exa responses. The Playwright suite exercises interrupted requests, offline recovery and repeat submissions in Chromium.

```sh
npm run lint
npm run build
npm test
npx playwright install chromium
npm run test:browser
```

</details>
