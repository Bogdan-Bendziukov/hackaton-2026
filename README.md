# Go beyond your stack

Learning paths from a skill profile and a goal, built in **TypeScript (Node.js)**.

`skills.json` is unchanged from the starter kit. Goals are lists of skill ids from that tree (see `goals.json`).

## Stack

- **TypeScript (Node.js)** with Express
- SQLite file store (`data/app.db`, created locally)
- One-page UI in `public/`

## Run locally

Requires Node.js 20+.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Profile, gap, path, and progress work with no API key.

## Agent (optional LLM)

Copy `.env.example` to `.env` and set a key only when you want the agent to rewrite the path:

```bash
cp .env.example .env
```

| Variable | Required | Purpose |
|---|---|---|
| `LLM_API_KEY` | for agent only | Auth for an OpenAI-compatible chat API |
| `LLM_BASE_URL` | no | API base URL (default `https://api.openai.com/v1`) |
| `LLM_MODEL` | no | Model name (default `gpt-4o-mini`) |

The LLM call suggests skills to add or drop from the tree-derived learning path. If the key is missing or the call fails, the UI shows a clear message and keeps the tree path.

Keep `.env` out of git (it is gitignored).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the server with reload |
| `npm start` | Start the server once |
| `npm test` | Run skill/path unit tests |
| `npm run typecheck` | TypeScript check |

## Challenge notes

Original starter docs: skill graph in `skills.json`, distance tiers in `STACK_TIERS.md`, decision log in `.worklog/README.md`.
