---
title: Business Ledger and Agent Interaction Design for 3D Smart Parking
excerpt: Reusing the Enterprise AI Cockpit backend, a reproducible year of synthetic parking records, server-side role checks, a versioned POI road graph, and AG-UI events connect a fullscreen 3D campus to parking recommendations, work orders, analytics, and voice/vision controls.
---

In the [previous 3D rendering optimization note](/articles/3d-smart-parking-engineering), we reduced the campus model footprint and added patrolling vehicles, rotating wheels, and a fixed-distance chase camera across desktop and mobile browsers.

With rendering settled, the next step was connecting concrete parking workflows—visitor bay recommendations, security alert checks and work orders, operator revenue and utilization reports, and natural-language camera/panel coordination—while keeping the 3D canvas fullscreen and reusing the existing Enterprise AI Cockpit backend (`Spring Boot + MySQL + pgvector`) without deploying a separate agent service.

[Desktop scene](/smartParking/) · [Mobile landscape scene](/smartParking/mobile) · [Frontend source](https://github.com/caibinice/3dSmartParking) · [Backend source](https://github.com/caibinice/enterprise-ai-cockpit)

![Parking recommendations inside the fullscreen 3D scene](/images/parking-agent-recommendation.png)

## Generating a 365-day conservation-checked ledger from public data

If chat answers, dashboard charts, and 3D bay states disagree on basic numbers, users lose trust immediately. Because live campus gate and sensor logs were not available, we extracted daytime occupancy patterns from [UCI Parking Birmingham](https://archive.ics.uci.edu/dataset/482/parking%2Bbirmingham) (compiled by Birmingham City Council/NCP and Daniel Stolfi from partial 2016 daytime observations; source hash and license notes are kept in the repository).

After removing invalid capacities and out-of-range counts, weekday and weekend curves were grouped into 15-minute slots and combined with explicit synthetic night curves, seasonal factors, zone weights, and a fixed random seed to produce **365 days from 2025-10-03 through 2026-10-02**:

| Dataset table | Rows | Purpose |
|---|---:|---|
| 15-minute zone occupancy snapshots | 105,120 | Live availability, utilization, and peak-hour trends |
| Anonymous synthetic parking stays | 167,906 | Arrivals, departures, durations, and simulated fee settlement |
| Synthetic operational alerts | 365 | Security inspection, fault localization, and work-order flows |

Zone capacities are A=120, B=100, and C=80, obeying strict occupancy conservation across consecutive intervals:

```text
current occupancy = previous occupancy + arrivals - departures
0 <= occupancy <= zone capacity
```

Arrivals open anonymous stays and departures settle them in integer cents (`paid_cents`) under a standalone simulated tariff (not a real hospital fee schedule). Revenue reports aggregate settled `paid_cents` directly in SQL rather than multiplying occupancy by an estimated ticket price:

```sql
SELECT COUNT(*) AS settled_stays,
       COALESCE(SUM(paid_cents), 0) AS paid_cents
FROM parking_stays
WHERE dataset_id = 'parking-year-v1'
  AND exited_at >= :from
  AND exited_at < :to_exclusive;
```

Fixed input hashes, seeds, and date ranges make generation deterministic; database imports back up beforehand, enforce idempotent keys, and verify row counts. Every UI panel labels the synthetic source and sampling timestamp rather than presenting historical values as live sensor feeds.

## Enforcing role permissions on backend endpoints

Access control cannot rely on system prompt instructions. Every parking GET and write endpoint verifies a server-signed session principal and rechecks named staff accounts against the database, using BCrypt password hashes and 30-minute sessions:

| Role | Permitted scope | Model & security rules |
|---|---|---|
| Visitor | Availability, recommendations, POIs, routes, local parking guide | Uses local rules and knowledge without paid model calls |
| Security | Alerts, entry/exit logs, work-order submission & verification, confirmed canvas vision queries | Restricted to safety/facility APIs; no fee-ledger access |
| Operator | Fee ledger, day/week/month/year reports, audit logs, work-order approval & closure | Defaults to Flash (thinking enabled), with authenticated Pro option |
| Administrator | Staff accounts, parking knowledge initialization, road graph maintenance | Full config access; disabling an account invalidates active tokens |

Modifying role metadata in the browser console does not elevate server permissions.

## Routing and recommendations over a versioned POI road graph

Language models do not output raw `(x, y, z)` coordinates, which easily drift inside buildings or cut through walls. Instead, a versioned **POI road graph** maps discrete semantic IDs (such as `outpatient` or `zone_c`) to validated scene coordinates:

1. **Semantic target selection**: the model selects stable POI IDs; graph saves check unique IDs, finite coordinates, valid edge endpoints, and optimistic versions.
2. **Dijkstra pathfinding**: routes run only across open nodes and edges, labeling model-scale distance estimates and returning explicit errors when a path is closed or disconnected.
3. **Multi-factor scoring**: full, closed, unreachable, or preference-mismatched zones are filtered out first, then scored by walking distance, open bays, charging support (Zone B), and a 10-bay emergency reserve in Zone C (zone-level demo capabilities rather than per-bay sensor feeds).

## Human-confirmed work-order workflow

`workorder.prepare` only creates a draft; staff review the alert, add notes, and explicitly confirm before writing to the database. State transitions move cleanly through Pending review, Operator approval, Security assignment, On-site verification, and Operator closure:

![Human-in-the-loop work-order workflow with confirmation gate, idempotency, and database row locks](/images/parking-workorder-approval-flow.png)

Idempotency keys prevent duplicate creation, open orders on the same alert are reused, and state transitions check row locks and optimistic versions inside transactions. The model handles summarization and drafting, while operational decisions and physical gate controls remain strictly with staff.

## Pre-aggregated reports and AG-UI event streaming

Operations views filter by date and zone, showing capacity-weighted utilization, settled stays, and simulated receipts, with full daily CSV export alongside an 18-row table preview.

![Annual synthetic parking ledger analytics](/images/parking-agent-year-report.png)

Day, week, month, and year summaries are anchored to the dataset's latest date and pre-aggregated by the cockpit process at **02:15 Asia/Shanghai** via SQL without model calls.

For chat-to-scene coordination, `/api/parking/ag-ui` streams standard SSE lifecycle, text, tool-call, and state events, carrying reports, routes, drafts, and citations in named `CUSTOM` events:

```json
{
  "type": "TOOL_CALL_ARGS",
  "toolCallId": "action-0",
  "delta": "{\"target\":\"outpatient\"}"
}
```

The frontend validates every event with `@ag-ui/core` schemas before running its local tool allowlist, disables Nginx SSE buffering, halts pending camera actions on cancellation, and preserves multiple report cards within a single reply.

## Voice interruption and 3D canvas snapshot Q&A

1. **Voice wake word and interruption**: single-shot, wake-word, and continuous modes share the same role-bound tools via browser `SpeechRecognition` and `speechSynthesis`. Saying the wake phrase interrupts active narration, echo matching reduces self-triggering, and the microphone defaults to off and stops when backgrounded.
2. **Canvas snapshot inspection**: capturing a visual query previews only the 3D WebGL canvas (excluding chat and account UI) for staff confirmation, validates JPEG format and size limits on the backend, and calls vision-enabled `deepseek-flash` to describe visible road and bay conditions without triggering scene mutations or storing images.

## Closing reflections

From lightweight 3D rendering to integrating with the Enterprise AI Cockpit backend, one engineering thread runs through the project: **a 3D digital twin needs consistent, verifiable operational data beneath it, and an AI agent needs explicit topology constraints, server-side permission boundaries, and structured UI protocols to participate safely in real workflows.** Keeping conservation-checked data, role checks, road topology, and AG-UI events cleanly separated also makes it straightforward to swap in real IoT adapters, surveyed maps, and hospital tariffs later without rewriting the workflow layer.

Explore the live desktop and mobile landscape scenes at [3D Smart Parking](/smartParking/).

## References

- [UCI Parking Birmingham dataset and license](https://archive.ics.uci.edu/dataset/482/parking%2Bbirmingham)
- [Dataset DOI](https://doi.org/10.24432/C51K5Z)
- [AG-UI event specification](https://github.com/ag-ui-protocol/ag-ui/blob/main/docs/spec/1.0/schema.mdx)
- [DeepSeek vision documentation](https://api-docs.deepseek.com/guides/vision/)
