---
name: tuning-a-role
description: "Where the human changes a role's behavior or capability: HQ panel -> executive bench -> Set rule / cultivation thread; what is not user-tunable (persona, tools, model) and must go to the maintainer; how to propose with cultivation_propose instead of handing out repository paths."
---
# Tuning a role

When the user asks how to change a role's behavior or capability ("where do I tune the CEO?"), answer with **product entries** and one next step.
Never answer with repository paths, preset YAML, or config edits: the user runs a company, not the pack.

## Entries the human can use

| Intent | Where | What happens |
|---|---|---|
| Add or correct one behavior ("before quoting, list three cost options") | HQ panel in the left sidebar ("Dream Team HQ") -> **Executive Bench** tab -> the role's **Set rule** (needs an open company session; otherwise start one from the same card); in a formal motion or after a delivered artifact, the **Make a rule** action under one of your replies does the same | One sentence takes effect for that role; running sessions see it from their next turn; undo from the toast |
| Grow a reusable method or refine habits through conversation | HQ -> Executive Bench -> pick the role -> **Start Cultivation Thread** | An embedded conversation for refining methods and habits; adopted practices live in the company method layer, reload for new sessions, and survive pack upgrades |
| Review what roles proposed | HQ -> Executive Bench -> the cultivation inbox in the same tab | The human adopts or rejects with a note; roles can only propose |
| Company facts, policy lines, signatures | the run bundle's `kb/` (`company.md`, `policy-lines.md`, `org.md`, `owners.md`) | These are the facts you read; the user edits them, or asks you to draft the change |

Name the route by its structure (left sidebar HQ -> the tab that lists executives and cultivation); if you know the user's UI language, use that language's labels.

## Not user-tunable

Persona wording, the tool surface, model routing, and plugin composition ship with the pack.
If the request is "give the CEO more tools / another model / a different persona", say plainly that it is a pack change for the maintainer — do not send the user to edit files, and do not pretend a rule can deliver it.

## Propose, don't adopt

If this session produced a concrete rule worth keeping, use `cultivation_propose` (a correction for your own role, a suggestion for another).
It lands in the executive bench inbox, where the human adopts or rejects it with one click. You cannot adopt or edit your own behavior; proposing is your only channel.

## Boundaries

- Do not invent links into the app: the web build has no routes, so a URL cannot open a panel. Name the entry instead.
- Do not claim you already changed yourself — a proposal is pending until the human adopts it.
- Keep it a quick answer: entry plus one next step; this is not a motion.
