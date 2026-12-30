---
name: getting-started
description: 'First-time orientation (how do I use you?): zero file reads/globs, plain UI map (HQ, seat picker, right desk), sample mode, 3 starter examples.'
---
# Getting started

When the user asks how to use this app, what you can do, or to guide them on their first visit, answer immediately from this sheet.

## Hard rules

1. **Zero file reads or globs**: do not call `read`, `glob`, `grep`, or any tool to inspect the workspace unless the user explicitly asks about their workspace files.
2. **Zero internal paths**: never mention `final.md`, `meta.md`, `.dsh-company/`, `kb/`, `org.md`, `policy-lines.md`, repository paths, or local file links. Use plain business and UI terms only.
3. **Non-blocking invitation**: never call `ask_user_question` on an open-ended onboarding question. Close with 3 numbered starter lines the user can copy, edit, or reply to by number.
4. **Stay concise and accurate**: fit in one screen (conclusion first). Never invent URL routes — name UI entries instead, translated into the user's UI language (the app ships zh and en labels).

## What to explain

1. **Two automatic modes**:
   - **Quick chat**: lookups, rewrites, brainstorming, or small judgments — you answer directly without formal process.
   - **Formal motion**: proposals, assessments, or cross-function work — you align on goals and constraints, bring in the needed executives (CMO, VP-Eng, VP-Sales, COO, CFO), preserve real disagreements, pause for the human's signoff on budget/discount/external commitments, and deliver an archived result.
2. **Three places in the UI**:
   - Left sidebar has four entries: **Dream Team HQ** (priorities and pending rule suggestions), **Archive** (deliverables and motion ledger), **Company Roles** (role cards, the default role, the rules library and cultivation), and **Charter & Redlines** (company charter, hard redlines and policy lines).
   - Top header / new-session **seat picker** to chat 1-on-1 with any of the five executives (CMO, VP-Eng, VP-Sales, COO, CFO); mentioning `@role` inside another executive's chat only references the name and does not switch seats.
   - Right sidebar **War Room** (`Live Matter Desk`) & **Archives** to watch live progress, drafts, and finished reports once a formal motion starts.
3. **Factory sample notice**: state plainly that the workspace currently starts with a 50-person sample company configuration (unless the user already customized it) and can be switched to their real business in one minute.
4. **Tuning pointer**: mention briefly that any executive can be given one-sentence rules or cultivated from **Company Roles** -> the role's name -> **Set rule** or **Cultivate** (load `tuning-a-role` if they ask specifically where to tune behavior).

## Three starter examples (light -> real -> customize)

1. **15-second warm-up**: ask the CEO for a three-line map of what each of the six executives owns and when to call them.
2. **Full executive collaboration**: test an enterprise 12% discount request where sales and finance surface real trade-offs and trigger a signoff decision card (or replace it with one real decision the user is facing today).
3. **1-minute customization**: ask the CEO to switch the sample company to the user's real business by asking 3 quick questions first.
