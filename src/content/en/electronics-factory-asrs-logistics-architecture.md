---
title: Business Workflows and Architecture Design for Automated AS/RS Logistics in an Electronics Factory
excerpt: Tracing cross-floor material movement from a ground-floor automated high-bay warehouse to second-floor production lines, showing how physical constraints map cleanly into a four-layer architecture, multi-stage relay orchestration, hybrid push-pull device protocols, and ledger-isolated state machines.
---

In ordinary office or enterprise software, when an operation fails midway, the backend simply rolls back a database transaction and everything returns cleanly to its previous state—with no physical cost or leftover side effects. Inside an automated high-bay warehouse for electronics manufacturing, however, that safety net does not exist.

Here, software commands move physical equipment across multiple floors. The first floor typically houses high-density double-deep storage racks, receiving docks, manual picking stations, line-side buffer racks, and automated palletizing cells, while the second floor hosts SMT assembly lines, circuit-board machining centers, and staging buffers. Vertical continuous lifters and roller conveyors connect the two levels. The moment a mobile robot lifts a tote out of a rack, or a conveyor feeds a tote into the vertical lifter, its physical position has changed irreversibly. Rolling back a database transaction after a timeout does not move the tote back—it creates a painful mismatch where parts sit on the production floor while the ledger insists they are still in storage.

To explain this shop-floor workflow without assuming every reader writes code—making it easy for line supervisors, process engineers, and hardware integrators to follow—we can compare the entire automated logistics network to a familiar **office-building bulk food delivery network**.

| Everyday delivery analogy | Factory system or device | Actual responsibility on the shop floor |
|---|---|---|
| Office staff placing an order | Manufacturing Execution System (MES) | Demand source. Requests raw materials or empty totes when a line runs low, specifying what is needed and where without worrying about storage aisles. |
| Restaurant counter & ledger | Warehouse Management System (WMS) | Inventory book of record. Tracks batches, order compliance, slot selection, reservation locking, and each tote's unique license plate barcode (LPN). |
| Platform dispatch hub | Warehouse Execution System (WES) | Orchestration middle layer. Splits end-to-end requests into staged relay tasks across heterogeneous hardware, tracks execution, and updates inventory only after verified arrival. |
| Rack picker & floor courier | Hardware Vendor A mobile robots (CTU / AGV) | Narrow-aisle rack retrieval and horizontal 1F floor transport between high-bay racks, picking benches, buffers, and lifter entrances. |
| Dedicated freight elevator & belt | Hardware Vendor B roller conveyors & lifters | High-throughput cross-floor transport spine. Queries routing at scanner gates, moves totes vertically between floors, and diverts boxes to target stations. |
| Central pallet packing station | Hardware Vendor C 6-axis palletizing robot arm | End-of-line palletization on 1F. Stacks finished-goods totes neatly onto wooden pallets according to rules and triggers forklift swap alerts when full. |

Moving from business needs to physical constraints, and translating those constraints into system boundaries, task relays, communication patterns, and state isolation, is the core focus of this architecture.

## Drawing clear boundaries with a four-layer collaborative architecture

A common temptation in industrial integration is cutting corners—letting a production system talk directly to floor robots, or having the inventory system assemble device-specific payloads. That may look simpler early on, but as soon as lines are reconfigured, hardware vendors are swapped, or congestion hits, inventory rules and device-control logic entangle until every change carries high operational risk.

To avoid this, the design enforces a four-layer separation where each tier makes decisions only within clear boundaries.

![Figure 1 Four-layer collaborative architecture and communication topology for automated electronics factory logistics](/images/asrs-four-layer-architecture.png)

For readers less familiar with warehouse automation, it helps to clarify **what WES (Warehouse Execution System) does**. Older setups often rely on just two layers—WMS for accounting and WCS/PLC for single-machine control. In a multi-vendor, multi-floor plant where conveyors run continuously while robots travel for minutes, pushing relay splitting, failure recovery, and ledger guards into WMS quickly bloats the accounting layer. WES sits right between WMS and bottom-layer device control as the **coordinating bridge**: upward, it receives logical transport orders from WMS; downward, it splits them into hardware relay segments, absorbs vendor protocol differences, and gates inventory posting behind verified physical arrival (see also [this introductory overview of WES](https://zhuanlan.zhihu.com/p/16348697196)).

| Architecture tier | Primary ownership | Explicit non-responsibilities |
|---|---|---|
| MES | Production schedules, line feeding requests, empty-tote calls, completion reporting | Does not track rack coordinates or decide which robot moves a bin |
| WMS | Inventory ledger, lot traceability, putaway/allocation rules, slot occupancy (`IDLE / RESERVED / OCCUPIED`) | Does not track vehicle routes, lifter queues, or conveyor diverter timing |
| WES | Persistent task ledger (`logistics_task`), multi-stage relays, trace logs (`task_trace_log`), arrival-gated ledger posting | Does not perform LiDAR obstacle avoidance, fleet traffic control, or motor actuation |
| Hardware Control (RCS / PLC) | Map navigation, collision avoidance, conveyor motor starts/stops, pneumatic gripper motion | Holds no inventory books of record and never alters business documents directly |

Alongside system boundaries, a practical detail often decides how smoothly a plant goes live: **four-level location mapping**.

Operators speak in shop-floor names like "1F Picking Station 1" or "2F Processing Machine 3". WMS tracks logical locations (`L1-PICK-01`, `L2-LINE-03`), while physical equipment relies on QR coordinates, reflectors, or photoelectric stops. Hardcoding hardware point codes inside business logic means moving a buffer rack by two meters requires a software release. Storing these relationships in a configurable `location_mapping` table insulates core workflows from shop-floor layout adjustments.

![Figure 2 Four-level location addressing chain from business station to hardware sensor](/images/asrs-four-level-location-mapping.png)

When stations are relocated during workshop upgrades, implementation engineers only update the mapping table without touching orchestration code.

## Matching physical space to software relays across floors

Newcomers inspecting the backend often ask why a single cross-floor tote delivery generates two or three linked sub-tasks in `logistics_task` rather than having one mobile robot drive from a 1F rack straight up to a 2F machine.

Looking at the facility cross-section explains why physics and economics dictate multi-stage relays:

![Figure 3 Cross-floor physical layout and multi-stage relay profile](/images/asrs-cross-floor-physical-relay.png)

1. **Different mechanical strengths**: Vendor A's narrow-aisle CTUs and AGVs excel at floor transport and high-bay rack retrieval, but they cannot climb vertically between floors. Conversely, Vendor B's vertical continuous lifter and 2F main roller conveyor rapidly cross floors and sort totes across dozens of stations, yet cannot reach inside high-bay racks.
2. **Throughput and fleet economics forbid riding the elevator**: Vertical lifters are a facility bottleneck, while mobile robots are costly assets. Sending an AGV into a lift shaft to ride up, wait for unloading, and return idle cuts ground-floor picking throughput sharply. Placing buffer docks at the lifter entrance lets robots drop totes and immediately take their next job while the lifter and conveyors run continuously.

WES faithfully mirrors this physical relay in software:

- **Unified tracking key**: Every segment in a delivery shares the same **container barcode (LPN)** and source business order reference for end-to-end auditability.
- **Explicit predecessor gating**: The first segment (1F robot retrieval to lifter intake) is released immediately; the second segment (lifter transit and 2F conveyor sorting) is persisted in a waiting state linked to the first segment's ID.
- **Arrival-unlocked handoff**: Only when Vendor A's robot reports verified drop-off at the lifter entrance does WES release the downstream conveyor task, preventing premature routing errors.

Mapped onto cross-system swimlanes, physical steps ①–⑦ unfold across four stages from T0 to T3:

![Figure 4 End-to-end cross-system interaction sequence across stages T0 to T3](/images/asrs-end-to-end-sequence.png)

## Choosing push or pull by matching each device's physical rhythm

Within one workshop, equipment operates on vastly different time scales. Forcing every device onto one communication style either stalls high-speed conveyors or floods long-haul robot links with pointless polling. Instead, the gateway pairs each equipment family with a communication pattern suited to its physical cadence.

### Mobile robots and shuttles asynchronous dispatch and milestone callbacks

A Vendor A AGV/CTU trip takes tens of seconds to several minutes, subject to traffic yield rules, aisle queues, and charging schedules. WES therefore adopts **periodic push dispatch plus milestone callbacks**: a scheduler scans released tasks in `logistics_task` within concurrency caps, dispatches orders to the fleet controller, and frees worker threads until the robot reports two milestones—**leaving the source slot** (transitioning to in-transit and safely releasing the rack slot for incoming putaway) and **arriving at the target dock**.

Two domain-specific mechanisms refine this robot loop:

1. **Double-deep rack shuffle avoidance**: High-density racks store two bins deep per bay—a shallow outer bin facing the aisle and a deep inner bin behind it. Before releasing a deep-slot pick, the scheduler checks whether the shallow slot is occupied; if blocked, it finds an open slot in the same aisle, idempotently inserts a shallow relocation task first, and proceeds with the deep pick only after the obstruction moves.
2. **Station stay-and-continue picking**: Electronics assembly often needs one component reel rather than a whole tote. When a CTU arrives at a 1F manual picking desk, it waits on site while the operator scans out required parts, then receives a continuation order to carry the same tote back. Crucially, **surplus-material returns carry an inventory-transfer flag, whereas completely emptied totes return physically without altering stock ledgers**.

### Roller conveyors and lifters synchronous route queries and consume-and-delete

Vendor B's conveyors and vertical lifter run continuously; totes pass photoelectric scanners without stopping for multi-second polling. When a box triggers a scanner at an entrance or diverter, the PLC immediately issues a **synchronous pull query** asking WES for its next destination and tail-box flag so diverter gates act in milliseconds.

Two shop-floor lessons shape this high-speed path:

- **Reject-lane diversion on barcode read failures**: Reused totes inevitably accumulate scuffed or dirty labels. On a missed scan, the PLC instantly diverts the tote into an exception lane rather than stopping the main conveyor spine, letting operators rescan with handheld PDAs without halting plant flow.
- **Consume-and-delete staging in `bin_return_buffer`**: Returned bins from 2F may be empty, surplus materials, or finished sub-assemblies. MES writes each tote's current return type to `bin_return_buffer` beforehand so the scanner query knows where to route it. Crucially, **WES physically deletes the row immediately upon successful consumption rather than flipping a status flag**. One plastic tote can circulate between floors a dozen times a day; keeping old rows invites network retries or missed updates to misread a stale status and misroute valuable assemblies into empty-bin washing buffers.

### Palletizing robot arm pre-release pallet checks and full-pallet resets

Finished-goods outbound orders follow routing rules first: inter-plant shipments exit straight through a 2F corridor without descending, whereas local-park goods travel down the lifter to Hardware Vendor C's 6-axis palletizing arms on 1F.

To ensure a robot arm never drops finished cartons onto an empty floor space, WES checks **empty wooden pallet readiness** across palletizing docks before releasing boxes onto the arm feed roller. Each stacked box increments the dock counter; once the stack reaches that tote spec's limit, WES emits a full-pallet alert for forklift replacement and locks further releases until an operator places a new pallet and hits the ready confirmation button, resetting the count cleanly.

## Protecting inventory integrity by separating physical motion from accounting

During commissioning of automated warehouses, the sharpest operational complaints rarely concern robot speed—they come from two dreaded forms of book-to-physical drift:

- **Ledger moved, goods did not**: Screens say parts arrived at the 2F line, yet operators find an empty shelf because software deducted inventory too early while a robot stalled mid-route due to an emergency stop or low battery.
- **Goods arrived, ledger did not**: Totes clearly sit on the workstation rack, yet scanning with a handheld throws "no available inventory" because a database lock contention or quality hold rolled back accounting just as the box arrived.

The clean solution is decoupling **physical transport progress** from **inventory settlement outcome** inside `logistics_task` using four orthogonal state fields:

| State dimension | Question answered | Key states & rules |
|---|---|---|
| 1. Release (`release_state`) | Is this segment allowed to run yet | `PENDING` (waiting for predecessor segment or manual release) / `RELEASED` |
| 2. Dispatch (`dispatch_state`) | Did the external device controller accept it | `QUEUED` / `DISPATCHED` / `FAILED` (auto-suspends after repeated retry threshold) |
| 3. Physical execution (`execution_state`) | Where is the physical tote right now | `NOT_STARTED` / `IN_TRANSIT` / `ARRIVED` / `ABORTED` (updated solely by hardware events) |
| 4. Accounting (`accounting_state`) | Has the WMS stock ledger settled | `PENDING` / `SETTLED` / `FAILED` / `SKIPPED` (runs only after `execution_state == ARRIVED`) |

![Figure 5 Four-dimensional task state machine and three hardware interaction patterns](/images/asrs-state-machine-and-modes.png)

Keeping arrival callbacks idempotent, locked per container LPN, and non-destructive to physical facts follows one concise flow:

```text
function onHardwareArrivalCallback(event):
    task = findTaskByKey(event.task_id)
    if task is null or task.execution_state == ARRIVED:
        return  // Idempotent guard: ignore duplicate arrival notifications

    lock = acquireDistributedLock("task:" + task.container_lpn)
    try:
        // Step 1: Honor hardware arrival, persist physical state, unlock next relay
        task.execution_state = ARRIVED
        savePhysicalStatus(task)
        releasePredecessorLockForNextSegment(task)

        // Step 2: Skip stock transfer for empty/relocation bins; otherwise isolate TX
        if not task.requires_inventory_move:
            task.accounting_state = SKIPPED_NO_MOVE
            return

        txResult = tryExecuteInventoryTransfer(task)
        if txResult.ok:
            task.accounting_state = SETTLED
        else:
            // Never roll back physical arrival on stock locks or holds:
            // isolate accounting failure for safe out-of-band reconciliation
            task.accounting_state = FAILED
            task.error_reason = txResult.error_message
    finally:
        lock.release()
```

Paired with full request/response records in `task_trace_log`, field engineers can pinpoint any stall cleanly along `release -> dispatch -> execution -> accounting`. High-frequency hardware exceptions follow predictable containment rules:

| Shop-floor anomaly | Observable symptom | Automated containment & recovery |
|---|---|---|
| Conveyor scan failure | Dirty or skewed barcode unreadable | PLC diverts tote to exception spur without halting mainline; PDA rescan resumes flow. |
| Putaway bin already full | Storage fork senses an occupied slot | Robot halts and reports; WES marks slot `ON_FULL` and dynamically reassigns an open bay in the same aisle. |
| Pick bin unexpectedly empty | Fork reaches an empty slot | Robot reports; WES marks slot `OFF_EMPTY`, aborts task to stop wasted dispatches, and triggers cycle count. |
| Repeated dispatch errors | Vendor gateway timeout or network blip | Error counter increments up to circuit-breaker cap, suspending retries to avoid cascading load. |
| Physical arrival, ledger rollback | Tote is at workstation but scan fails | Task stays safely isolated as `ARRIVED + FAILED` without re-dispatching robots; once holds clear, re-run settlement alone. |

## Key architectural trade-offs and system evolution

Industrial software rarely matches textbook diagrams straight out of the box; it reflects practical compromises between shop-floor network realities, legacy ERP/WMS constraints, and maintainability.

![Figure 6 Mapping shop-floor constraints to engineering patterns and operational benefits](/images/asrs-architecture-tradeoffs-matrix.png)

Three explicit engineering trade-offs stand out in hindsight:

1. **Database-backed task polling (Outbox pattern) instead of immediate message queues**: Writing `logistics_task` in the same database transaction as inventory reservation guarantees atomic consistency between stock locks and task creation without distributed two-phase commits, while sparing plant operations from maintaining a Kafka/RabbitMQ cluster and letting supervisors inspect and prioritize queued tasks directly in tables. The cost is second-level polling delay and rising scan load at high volume—addressed over time through device-partitioned scans, archiving, and selective event triggers.
2. **Leveraging legacy inventory kernels while isolating concurrency and vendor diversity**: Rather than rewriting complex lot and financial posting rules inside WES, arrival settlement invokes WMS's proven bulk-transfer kernel guarded by LPN-level distributed locks to curb row-lock contention. On the hardware side, strategy routers and anti-corruption adapters isolate Vendor A, Vendor B, and Vendor C payload quirks at the perimeter so core state transitions never bloat.
3. **Evolving from passive isolation to proactive observability and archiving**: Circuit-breaking retries and `ARRIVED + FAILED` isolation protect uptime, yet isolated records still wait silently unless someone watches dashboards, and `task_trace_log` grows steadily. Next iterations naturally wire IM alerts for exhausted retries, failed postings, and stale `bin_return_buffer` rows alongside automated table archiving.

## Closing takeaways for cross-system hardware integration

Stepping back from specific robot arms and conveyors, three architectural principles generalize cleanly across cyber-physical and multi-system integration projects:

1. **Put a persistent task ledger ahead of long, irreversible workflows.** Split release, dispatch, physical progress, and financial settlement into separate state axes rather than wrapping remote calls in one brittle synchronous transaction.
2. **Adapt communication patterns to each device's physical tempo.** Pair slow travel with async dispatch and callbacks, and continuous belts with synchronous route pulls—keeping only state semantics and failure isolation uniform.
3. **Shield the core domain with strict tier boundaries and configuration mapping.** When lines move or new hardware vendors join, updates should land in mapping tables and thin perimeter adapters rather than rippling through inventory books.
