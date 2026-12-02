# Go beyond your stack – build learning paths in an unfamiliar stack

Everything you need to build and submit. The skill graph and the decision log template sit next to this file. Questions go to the [#hackathon-2026](https://proxify.slack.com/archives/C0CM2646JDD) channel in the network Slack.

## Your distance and stacks

Your distance (close, medium, or far) and the stacks you can build in are on your dashboard in the Proxify Hackathons app.

## In this repo

- **This spec.**
- **`skills.json`:** the skill graph, a simplified version of Proxify's skill taxonomy. Each skill's `parent_id` is its category in the taxonomy, or `null` for a top-level skill. It stays the same for the whole event.
- **`DECISION_LOG.md`:** the decision log template.
- **`STACK_TIERS.md`:** the stack tiers table, showing the stacks in each distance for every home stack.

Clone this repo, then copy these files into your own new repository and build there. You can't push to this one. Your first commit in your own repository comes after kick-off.

## The five core capabilities

All five core capabilities must be shown working on screen in your demo. Designing your own input and output formats is part of the challenge.

| Capability | It must |
|---|---|
| Skill profile | Store a developer's skills, levels, experience and goal (a role, a project or a new stack). |
| Gap analysis | List the skills missing for the goal, starting from the skill graph. You can add other technologies, for example as prerequisites. |
| Learning path | Order the missing skills into steps, prerequisites first, within a time budget. Which skills are prerequisites is your design. The path must show how long it takes. How you handle the time budget is up to you: fixed, a few options such as fast, medium or slow, or dynamic. How you estimate time per step is your design too. |
| Progress check | Mark finished steps as done, work out what comes next, and recalculate the time left against the budget. Saving progress across restarts is your choice. |
| Agent feature | Use an LLM to generate or explain part of the path. Keep to the skills your service works with, prerequisites first. Show an error or fall back when an LLM call fails. Call the LLM only where plain code can't do the job, with a token limit on each call. |

## Extensions

Done with the five core capabilities? Go further with features of your own, and show each one in your video. Extensions don't add points, but if two shortlisted entries are tied, the one with more extensions wins.

## Interface and running it

- Any interface works: API, command line or UI.
- Your README explains how to run it locally.

## Submission checklist

| Item | What we need |
|---|---|
| Repository | A link to your code in your own public repository. |
| README | Names the stack you built in and explains how to run the service locally. |
| Stack | The stack you built in, entered in the submission form. |
| Demo video | Up to 3 minutes, screen recording only. All five core capabilities running on screen. Host it anywhere (YouTube, Vimeo, Loom) and send the link. |
| Decision log | Your main decisions and why you made them, using the template. About 150–200 lines. |
| Agent files | Your agent configuration as it lives in your repo (for example AGENTS.md, hooks, plugins, a `.claude` folder), plus any session logs your tool keeps. There's no set format. |

If your tool keeps no session logs, you can still take part. The parts of the agentic practice review that need logs will score zero.

## Where to submit

Submit from the challenge page in the Proxify Hackathons app, before Wed 9 Dec, 09:00 CET. Results come on Mon 14 Dec, 12:00 CET.

## Rules reminder

- Your first commit comes after kick-off. Public templates, generators, and libraries are fine; your own earlier code isn't, unless it's a public plugin or skill you wrote that other people already use.
- Build in one of the stacks from your assigned distance. Entries built outside it can't place.
- Deadline: Wed 9 Dec, 09:00 CET.
