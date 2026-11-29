---
name: crash-building
description: Rapid, high-craft execution workflow for finite, short-lived, spur-of-the-moment projects (showcases, trips, live events, single-purpose trackers). Use when shipping or iterating on a live one-off surface where today's hour and the next rollover matter more than multi-day scaffolding.
---

# Crash-Building

Use this skill for finite one-offs with a short active window — a trip page, a live event tracker, a showcase, or a spur-of-the-moment tool. Ship what the audience can open right now; a week of scaffolding is a failed build.

Keep all project-specific facts, domain details, stop lists, and deploy commands in that repository's `README.md` and `ROADMAP.md`. Keep this skill strictly project-agnostic.

## 1. The Core Loop

1. **Anchor on the live beat + next transition.**
   - Identify what is active right now and the single rollover coming next (midnight, venue change, departure, phase shift).
   - Leave later chapters dormant or date-gated until their morning arrives.
2. **Execute big swings in dependency order:**
   - **Swing 1 — Rollover & Sync Truth:** Ensure active phase, `"You are here"` indicators, default tabs/cameras, timezone clocks, and alert expirations transition automatically from live feeds across midnight and client-side syncs.
   - **Swing 2 — Live Feed Over Schedule Copy:** Never print `"Arrived since 7:00 AM"` or `"Underway"` from wall-clock time alone when a live position/status feed is available — verify live state first and fall back to `"Scheduled..."` if the feed is offline.
   - **Swing 3 — One Sharp Surface + Progressive Disclosure:** Keep the hero and lead story scannable at a glance. Consolidate raw reference/sensor tables into a collapsible `<details>` drawer with live summary pills in `<summary>`, and collapse nominal `"All clear"` cards into a quiet single-line bar.
   - **Swing 4 — Target Viewports & Steady Typography:** Measure on the screens actually used (shared `16:9` widescreen/TV + phone/foldable portrait and landscape). Keep multi-breakpoint CSS grid areas in lockstep, inspect neighboring components when modifying shared row/button classes, and apply `font-variant-numeric: tabular-nums` to ticking clocks and live metrics.
3. **Extend what is already running.**
   - Prefer 100% free, keyless public APIs/tiles and the existing host.
   - Introduce no new hosting project, auth layer, database, or paid API key unless explicitly requested (and flag any cost before building).
4. **Publish safely alongside live data pipelines.**
   - Localhost is the workbench; the public share URL is the deliverable.
   - **Static overlay hosts (no server build):** Copy only `index.html` and newly hashed JS/CSS bundles into the publish folder; delete an old asset hash only after `index.html` no longer references it; never copy build-time sample data over live production feeds.
   - **Scheduled collector coexistence:** Never stage live data/media paths in a UI commit, never run `git add -A`, and ensure any scheduled publisher runs `git pull --rebase --autostash` *before* copying and committing fresh snapshots so commits from other machines never cause non-fast-forward blocks.
5. **Clean close.**
   - Sync local and published data snapshots if needed, update `README.md` / `ROADMAP.md` / session notes to match shipped reality, commit explicit file paths by name, and stop.

## 2. Non-Negotiable Guardrails

- **Repo README wins over old handoffs:** Always read the repo's `README.md` stop list first; treat older handoff recipes that contradict it as obsolete.
- **Explicit staging only:** Name every file passed to `git add`. Never run `git add -A` or `git add .`.
- **Surgical edits:** When asked to remove a phrase or line, remove that line — not the whole component.
- **Plain language:** Strip military/ops jargon or buzzwords the audience rejected; write clear, human copy.
- **Live numbers only:** Compute counts and labels from the live feed; never hardcode a transient count from conversation history.
- **Privacy by default:** Never search for, infer, or store personal identifiers the user excluded, and keep personal device photos client-local unless told otherwise.
