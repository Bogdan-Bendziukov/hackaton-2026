# Work log

Record the decisions that shaped your solution, and why you made them. Pick real choices you had to weigh, not every small step. Judges and reviewers read this alongside your code, demo and agent files.

Keep it short: a few lines per field is enough. Don't put your name or other personal details in this file.

## Linking decisions to your git history

Every decision must be traceable in your commits. Follow these three rules:

1. **Give each decision an ID**: `D1`, `D2`, `D3`, and so on, in the order you make them.
2. **Log it when you make it.** Add the entry to this file in the same commit as the first code that carries the decision out, or in an earlier commit. Don't write the log at the end.
3. **Tag every commit that carries the decision out** with a trailer on the last line of the commit message:

   ```
   Add retry wrapper for outbound HTTP calls

   Decision: D4
   ```

   A commit that carries out more than one decision gets one trailer line per decision.

Don't squash, rebase or force-push your history, because that removes the link between this log and your code.

Check your links before you submit:

```
git log --grep="Decision: D4" --oneline
git log --oneline -- .worklog/README.md
```

The first command should list the commits for that decision. The second should show this file growing over the five days, not appearing in one commit at the end.

## About your build

| | |
|---|---|
| Stack you built in | TypeScript (Node.js) |
| Interface (API, CLI, UI, other) | UI (one page) plus JSON API |
| Coding agent(s) and model(s) | Cursor |
| LLM used in the agent feature | OpenAI-compatible chat (optional; default gpt-4o-mini) |
| Extensions built, if any | |

## Decisions

### D1. One Node server plus local SQLite

- **When:** day 1
- **Area:** architecture, data
- **Context:** The app must store users and keep an LLM API key off the client. A static site alone cannot do both safely. Hosting a remote database would add accounts and setup for anyone who only needs to run the demo locally.
- **Options considered:** static site with client-only state; Node server with a hosted database (MySQL/cloud); Node server with a local SQLite file.
- **Choice:** one small Express server in TypeScript, with SQLite as a local file (`data/app.db`).
- **Why:** `npm install` and `npm run dev` is enough for judges and for recording. The key stays on the server. No Docker, cloud account, or separate DB install. Trade-off: the database is a single machine file, not multi-instance.
- **Agent's role:** Asked the agent to scaffold the server, SQLite layer, and docs around this choice; steered away from hosted DB and from putting secrets in the browser.
- **Commits:** `280a734`
- **Looking back:** Same choice for a local demo. A hosted store would only matter if we needed shared multi-user hosting.

## Anything else

Optional: known limitations, shortcuts you took because of the five-day window, or what you'd build next.
