# Pledge Turbines

Personal and team sustainability pledges measured in kg CO2e from logged activity with versioned emission factors, a glide path to the pledged reduction, and a year-end projection.

![Screenshot](apps/pledge-turbines/docs/screenshot.png)


## This repository

```text
apps/pledge-turbines/   the app: React + Vite frontend, Rayfin data model (rayfin/), tests, demo walkthrough
shared/         shared package (@x10/shared): data store, sign-in runtime, UI kit, charts
tools/          deploy, seed, SQL and secrets-check scripts
```

Quick start (no Fabric tenant needed, runs in demo mode with sample data):

```bash
npm install
npm run dev
```

## The problem & standard

Workplace climate pledges ("I'll cycle to work and fly less") are often signed at an all-hands and never measured. Activity arrives in kilometres, kilowatt-hours, and meals; emission factors change mid-year; and two colleagues sharing a car both claim the full trip.

Pledge Turbines structures activity accounting around the **GHG Protocol Corporate Value Chain (Scope 3) Standard** (Categories 6 and 7) and **UK DESNZ/DEFRA Greenhouse Gas Reporting conversion factors**. Logs are priced strictly with the factor version valid on the activity date (`validFrom <= on`), offsets are capped at **10%** of annual baseline (excess is displayed but never counted), daily quantities are plausibility-checked, quiet pledges (14+ days without a log) have their projections marked unreliable, and carpool `tripKey` entries divide emissions by occupants while refusing over-claims.

## What it looks like

At blue hour, twenty-eight sustainability pledges stand as wind turbines arranged across four team ridges under a deep-blue twilight sky with a pale horizon band, instanced grass blades, and drifting wind streaks. Tower height scales with annual baseline emissions; rotor speed reflects the glide-path pace ratio (ahead spins briskly, on pace turns steadily, behind turns slowly with a pulsing nacelle aviation beacon, lapsed pledges feather still).

- **Lenses (1–5):** Pace, Category, Team, Baseline, Reduction.
- **View as (V):** Sustainability lead (all teams) or Pledger (personal focus).
- **Tools:** **Hub** (sign a pledge with an interactive baseline calculator), **Anemometer** (two-tap activity & carpool logger), **Factor book** (versioned emission factors), **Yield report** (printable team totals, carpool deduplication ledger, and offset cap audit).
- **Fallbacks:** `?nowebgl` renders a complete blue-hour SVG wind farm with identical encodings and CSS-animated rotors; reduced motion pauses all blades, grass sway, and wind streaks; **List** toggle displays the full accessible table.

## Prerequisites

- Microsoft Fabric Apps workload enabled in your tenant
- A Fabric workspace on an active capacity with Edit permission
- Node.js 20+

## Run locally

```bash
# At the repository root
npm install

# Run in offline demo mode (deterministic seed + persona switcher) on port 5336
npm run dev -w @x10/pledge-turbines

# Run against a Fabric-backed Rayfin environment
npm run dev:fabric -w @x10/pledge-turbines
```

## Deploy

```bash
cd apps/pledge-turbines
npx rayfin up --workspace-id <your-workspace-id>
```

## Seed

```bash
cd apps/pledge-turbines
npm run seed:fabric -- --admin-email you@org.com
```

To promote another user to Sustainability lead (admin), set `isAdmin: true` on their `Person` record.

## How it works

### Entities

| Entity | Purpose | Row-level security |
| --- | --- | --- |
| `EmissionFactor` | Versioned kg CO2e/unit factors (`validFrom`) | Authenticated read; admin-only writes enforced in `src/domain/turbines.ts` |
| `Pledge` | Personal annual baseline, reduction %, dates, team | Authenticated read; `claims.sub.eq(item.ownerSub)` on create/update/delete (`ownerSub` excluded on update) |
| `ActivityLog` | Activity or offset reading with `occupants` & optional `tripKey` | Authenticated read; `claims.sub.eq(item.ownerSub)` on create/update/delete (`ownerSub` excluded on update) |

### Rules (`src/domain/config.ts` & `src/domain/rules.ts`)

1. **Versioned factor pricing:** `factorAt(factors, mode, date)` picks the latest factor with `validFrom <= on`. Past logs are never re-priced; affected pledges are surfaced in the Today panel and Factor book.
2. **Glide path & projection:** `allowedToDate = baseline × (1 − reductionPct/100) × elapsedDays / 365`; `paceRatio = allowedToDate / effectiveActual`; `projection = effectiveActual + rolling28DayRate × daysLeft`.
3. **10% offset cap:** Logged offsets count up to `10%` of `baselineAnnualKg`; excess offsets are displayed in the inspector, table, and Yield report without reducing actual emissions.
4. **Plausibility & quietness:** Daily limits reject implausible entries (`commute ≤ 300 km`, `home_energy ≤ 150 kWh`, `cloud ≤ 500 kWh`). Pledges with 14+ days since their last log are flagged quiet with unreliable projections.
5. **Carpool deduplication:** Shared `tripKey` logs divide emissions by `occupants` (1–6); the domain refuses duplicate claims by the same owner or claims beyond `occupants`.

## Known limits

- Admin-only writes on `EmissionFactor` and carpool cross-user `tripKey` enforcement are validated in `src/domain/turbines.ts` because Rayfin RLS policies currently evaluate per-row user claims rather than cross-row aggregates or custom admin claims.
- Pledge Turbines supports internal workplace sustainability tracking and is not formal greenhouse-gas assurance.

## Later

- Optional CSV import of utility bills and corporate travel feeds.
- Automated reminders when a pledge approaches the 14-day quiet threshold.

## Gallery

**Title:** 12 Days of Fabric Apps: Day 11.4 – Pledge Turbines

**Blurb:** Turn vague workplace climate promises into measurable daily action with Pledge Turbines on Microsoft Fabric Apps, built for AI at Work. Twenty-eight team pledges stand as wind turbines at blue hour, scaling tower height to annual baseline and rotor speed to glide-path pace. Versioned emission factors price every commute, flight, and kilowatt-hour at its exact date without rewriting history, carpool keys prevent double-counting, and a strict ten-percent offset cap keeps reductions honest.

**Tags:** `Partner | 12 Days of Fabric Apps`

## License

MIT. See [LICENSE](LICENSE).
