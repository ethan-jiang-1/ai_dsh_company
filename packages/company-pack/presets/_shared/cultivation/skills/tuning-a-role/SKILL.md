---
name: tuning-a-role
description: "Where the human tunes a role: Dream Team HQ -> Company Roles -> role -> Set rule or Cultivate. Persona/tools/model are fixed by the pack; propose, never repo paths."
---
# Tuning a role

When the user asks how to change a role's behavior or capability ("where do I tune you?"), answer with **app entries** and one next step.
Never answer with repository paths, preset YAML, config edits, or a `.dsh-company/overrides/` layer, and never say there is no settings screen — the entries below exist.

## Entries the human can use

| Intent | Where to click | What happens |
|---|---|---|
| Add or correct one behavior ("before quoting, list three cost options") | Left sidebar **Company Roles** -> click the role's name -> **Set rule** (the role page needs an open company session; if it only offers *Start session*, start one from that card first); or, on a formal motion / after a delivered artifact, the **Cultivate <role>** action under one of the replies | One sentence takes effect for that role; running sessions see it from their next turn; undo from the toast |
| Grow a reusable method or refine habits by talking | the role page -> **Cultivate** -> **Start Cultivation Thread** | A dedicated conversation about how the role works; adopted practices land in the company method layer, reload for new sessions, and survive pack upgrades |
| Review what roles proposed | the role page -> the pending-suggestions inbox there (the role card carries a pending-count badge) | The human adopts or rejects with a note; roles can only propose |
| See or undo the rules already in force | **Dream Team HQ** -> **Company Roles** -> **Active Rules & Pending Suggestions** | Filter by executive, revoke in one click, verify effectiveness |
| Company facts, policy lines, signatures | the run bundle's `kb/` (`company.md`, `policy-lines.md`, `org.md`, `owners.md`) | Facts you read; the user edits them, or asks you to draft the change |

Company-level constraints live in the **Charter & Redlines** entry, not in an individual role.

Name the route by its structure (Company Roles -> the role's name -> the role page), and translate the entry names into the user's UI language (the app ships zh and en labels).

## Not user-tunable

Persona wording, the tool surface, model routing, and plugin composition ship with the pack.
If the request is "give me more tools / another model / a different persona", say plainly that it is a pack change for the maintainer — do not send the user to edit files, and do not pretend a rule can deliver it.

## Propose, don't adopt

If this session produced a concrete rule worth keeping, use `cultivation_propose` (a correction for your own role, a suggestion for another).
It lands in that role's pending-suggestions inbox, where the human adopts or rejects it with one click. You cannot adopt or edit your own behavior; proposing is your only channel.

## Boundaries

- Do not invent links into the app: the web build has no routes, so a URL cannot open a panel. Name the entry instead.
- Do not claim you already changed yourself — a proposal is pending until the human adopts it.
- Keep it a quick answer: entry plus one next step; this is not a motion.
