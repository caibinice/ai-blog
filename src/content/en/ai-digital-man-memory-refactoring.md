---
title: Rebuilding Long-Term Memory for an AI Digital Human Context Budgets and Thinking Benchmarks
excerpt: Unpacking the 65% vs 95% agent memory debate alongside Anthropic's memory architecture, then walking through a full memory ledger refactor, 119 context and KV cache benchmarks, and 242 thinking-effort trials that shaped our three-timescale production setup.
---

In the previous post, we walked through the four-layer monolith, dialogue harness, autonomous life loop, and 3D stage behind our stateful AI digital companion. In short daily chats, those changes already made conversations feel far more natural. Yet once we stretched usage across days, weeks, and 100+ turns, the first thing to break wasn't phrasing—it was **long-term memory refusing to let go of stale facts or attributing someone else's stories to the user**.

Right as we started chasing those multi-day memory bugs, discussions around Anthropic's agent memory architecture—specifically Dreaming consolidation and Knowledge Wikis—went viral alongside claims that "traditional vector RAG scores 65% while agent memory reaches 95%." Reading Anthropic's primary write-up and the cited papers closely revealed a much more nuanced picture than "delete your vector store for a free 30-point gain."

After untangling those benchmarks against four concrete memory failures reproduced locally, we overhauled the companion's memory architecture and ran **361 live DeepSeek Flash experiments** (119 context/cache runs plus 242 thinking-effort runs) to ground our window budgets, prefix cache economics, and reasoning tiers in real numbers. This post shares the architecture decisions and benchmark findings in full.

## 1. Untangling the "65% vs 95%" Claim Post-Write Governance Beats Blind Retrieval Swaps

Whenever a benchmark comparison claims a 30-point leap, the first check is whether the dataset, answer model, memory structure, and latency budget actually match. Putting the widely cited numbers side by side clarifies what really drives the jump:

| System / Benchmark | Reported Accuracy | Latency or Extra Cost | What the Headline Leaves Out |
| :--- | :--- | :--- | :--- |
| Mastra early semantic RAG vs. improved RAG vs. Observational Memory | Early semantic RAG ~65% → GPT-4o Top-20 RAG 80.05% → Observational Memory 84.23% (GPT-4o) / 94.87% (GPT-5-mini) | Extra Observer + Reflector consolidation calls | **Holding the answer model constant (GPT-4o), the real gain is 4.18 points**, not 30—the huge jump mixed a weak baseline with a model upgrade |
| Agent Zero Memory (LongMemEval) | Peak 95.60%; fixed-model ablation: lexical-only 93.40%, vector-only 94.00%, hybrid 95.20% | Peak config median latency 16.31s | **Inside the same memory structure, retrieval method changed scores by under 2 points**; vectors didn't magically fail |
| EverMemOS / EverOS (LoCoMo) | Hybrid vector + keyword 93.05%; updated repo GPT-4.1-mini re-eval 94.61% | Structured memory units + hybrid recall | Shows structured consolidation paired with hybrid search comfortably clears 94% |
| LongMemEval-V2 (filesystem trace search) | AgentRunbook-C 72.5% vs. RAG baseline 48.5% | 108.3s–139.9s per question | Deep raw-trace exploration excels offline, but is far too slow for interactive chat or voice |
| Chronos (dual linked timelines) | 95.60% on LongMemEval-S (Claude Opus 4.6) | Linked event timeline + raw dialogue trace | Strength comes from explicit temporal linking back to raw turns |
| Anthropic internal memory eval (~350k words, 25 questions) | Pure search 53% · Compiled Wiki alone max 48% · **Wiki + raw search 61%** | Combined approach saves ~20k tokens per question | **Compiled Wiki alone scored lower than pure search**; consolidated notes must be paired with raw-record fallback |

The real takeaway from Anthropic's agent memory work is not banning vectors—it is organizing memory across four distinct tiers: **raw immutable records → structured memory notes → consolidated knowledge/impressions (Dreaming / Wiki) → always-loaded compact context**.

Naive chunk-and-embed RAG fails in long-lived companions because it lacks **post-write memory governance**: it doesn't track speaker/subject attribution, can't distinguish a slip of the tongue from a genuine relocation, never invalidates old summaries when facts change, and has no fallback to inspect raw conversation turns when a summary is ambiguous. Recent companion-focused research reinforces the same gaps—confirming rather than guessing on ambiguity (AI Butler), maintaining source-to-memory lineage for invalidation (ClickHouse Loom), avoiding sycophantic over-personalization (OP-Bench), and knowing when *not* to bring up sensitive past events (HUSH-Bench).

## 2. Four Real Memory Failures Reproduced Locally From Forgetting to Unfixable Mistakes

Turning our own chat pain points into deterministic local repro cases surfaced four distinct failure modes:

1. **Stale rolling summaries overriding corrected facts**: The user corrected an earlier slip ("I work in Ningbo" → "actually I work in Hangzhou"). The fact table updated cleanly to Hangzhou, yet an older rolling summary still mentioned Ningbo. When a rephrased question ("where do I commute every day?") missed structured fact retrieval, only the stale summary entered the prompt—and the companion answered Ningbo.
2. **Attribute key drift between daytime extraction and nightly reflection**: Daytime incremental extraction wrote `workplace`, while nightly reflection wrote `work_city`. Exact-key deduplication let contradictory active records sit side by side.
3. **Third-party hobbies leaking into user proactive shares**: Mentioning "my colleague loves going to Xixi Wetland for birdwatching" wasn't strictly quarantined to a third-party subject or separated from share eligibility, causing the background scheduler to queue a birdwatching opener aimed at the user.
4. **Window eviction breaking elliptical hooks and co-created nicknames**: After 144 unrelated messages pushed recent history and summaries out of view, an active pending pottery hook matched "out of the kiln!" yet missed a terse "it's out!" Even subtler was cross-speaker co-creation: when Lin Zhixia suggested naming the user's windowsill narcissus "Three-Leaf Little Marquis" and the user replied only "haha sure, let's call it that," user-only fact extraction dropped the shared inside joke completely.

None of these four bugs goes away by raising Top-K or swapping in a bigger model. They require treating memory writes, invalidation, and read routing as an explicit state machine.

## 3. P0–P2 Memory Refactor Unified Ledger, Cascade Invalidation, and User-Controlled Cards

We rolled out the memory overhaul in three prioritized stages (P0, P1, P2), illustrated below:

![Figure 1 Long-term memory architecture inspired by Claude agent memory engineering](/images/digital-man-memory-architecture.png)

### P0: Single Write Ledger, Four Lifecycle Kinds, and Cascade Invalidation

Previously, daytime extraction, nightly reflection, and manual edits wrote to storage independently. Now every mutation passes through a **single write gatekeeper** enforcing four invariants:

- **Subject and canonical key normalization**: Every record explicitly separates `user` from third parties (`colleague`, `family`, `friend`) and maps synonymous attributes into canonical keys—enforcing single-value overwrite for mutable fields like workplace, home city, or nickname while keeping multi-value sets for hobbies.
- **Four explicit change lifecycles**:
  1. **Slip correction**: Retires the erroneous value outright so it never lingers as historical truth;
  2. **Life change**: Preserves prior state with bounded validity (`valid_from` / `valid_to`), distinguishing past from present cleanly;
  3. **Temporary exception**: Attaches an automatic expiry timestamp (e.g., "crunching on an architecture launch this week, hold evening check-ins");
  4. **Active retraction / forgetting**: Excludes the fact lineage and source quote from future recall while keeping the chat transcript intact.
- **Cascade invalidation + optimistic concurrency guard**: Whenever a core fact is corrected or forgotten, the ledger **cascades invalidation across affected rolling summaries, relationship impressions, pending hooks, and queued proactive candidates**. A conversation-level memory version counter ensures slow background batches can never overwrite a fresher manual user correction.
- **Strict split between "remember" and "proactively share"**: A colleague's hobby can be remembered to understand context, while `share_allowed` stays `false` so it never triggers an awkward proactive message.

### P1: Cross-Speaker Episodes and Three-Tier Read Routing

- **Cross-speaker episodic timeline**: Links multi-speaker evidence messages (e.g., Zhixia proposing a nickname plus the user's brief confirmation) into a dated episode so shared milestones survive window eviction. When multiple pending hooks are active and the user sends an ambiguous short message ("it's out!"), the companion asks which one rather than guessing.
- **Three-tier read routing**: Tier 1 serves everyday turns directly from the expanded 8K foreground history plus core active facts; Tier 2 retrieves structured facts and cross-speaker episodes; Tier 3 falls back on demand to raw conversation history for ambiguous references or third-party details ("who liked birdwatching at Xixi Wetland?")—mirroring Anthropic's finding that consolidated notes need raw search as a safety net.

### P2: Dreaming-Style Nightly Reflection and Transparent Memory Cards

Off-peak reflection shifted from free-form summarization to structured housekeeping: pruning expired temporary states, deduplicating entries, clearing records whose sources were excluded, and resolving residual conflicts. When no new messages occurred that day, reflection skips model inference entirely and is explicitly barred from inventing ungrounded facts.

On the frontend, the right-hand memory drawer exposes active facts, shared episodes, and relationship habits alongside the chat thread (with source-quote inspection, inline correction, and one-click forgetting in the latest UI revision):

![Figure 2 Companion sidebar memory cards view organizing shared episodes, user facts, and relationship habits in sync with the live chat](/images/digital-man-ui-memory-cards.png)

## 4. Context Budget Expansion and KV Cache Benchmarks The 119-Call Cost Ledger

While auditing the old prompt builder, we caught two hidden bottlenecks:
1. A tight `2,200`-token / `14`-turn history cap combined with the summarization cursor left only **~12 raw turns** in the foreground window—forcing summaries to guess things mentioned ten minutes earlier;
2. Omitting DeepSeek's thinking parameter silently defaulted the API to **`thinking=enabled, reasoning_effort=high`**, unknowingly slowing down casual replies.

We decoupled the summarization cursor from foreground history, expanded the persistent core persona from `516` to `1,663` characters (`~1,105` tokens across 19 nuanced scenarios) as a stable prefix for server-side KV caching, raised foreground history to **`8,000` tokens (up to 120 turns)**, and set a soft total input cap of **`16,000` tokens**.

To measure latency, recall, and real RMB cost instead of guessing, we ran **119 live DeepSeek Flash requests** across three controlled suites:

![Figure 3 Context window expansion, 100-turn needle sweep, and KV prefix cache benchmarks](/images/digital-man-context-cache-benchmark.png)

- **Exp 1 (Latency across 2 rounds × 12 prompts, including 4 distant 72-turn recall checks)**: The old `2.2K` config with hidden default High thinking took `1.860s / 1.432s` median and scored **`0/4`** on 72-turn recall. Explicitly turning thinking off cut latency to `1.098s / 1.012s` (still `0/4`). Moving to the expanded `7K` window with thinking off achieved **`0.925s / 1.111s` median** while hitting **`4/4`** on 72-turn recall.
- **Exp 2 (100-turn window sweep with long-term memory disabled, 4 clues planted at turns 12, 27, 39, and 58)**: `5,000` tokens retained 58 turns (`1/4` recall, `1.496s` median, `40.9%` cache hit); `7,000` retained 83 turns (`3/4`, `0.968s`, `37.7%`); **`8,000` tokens** retained 95 turns and scored **`4/4`** (`0.709s` median, `35.6%` cache hit).
- **Exp 3 (150-turn cross-day recall with rolling summary cleared)**: Round 1 caught two real edge cases (third-party hobby attribution and forced raw-message lookback for "who likes X"); after fixing both, Rounds 2 and 3 cleared all 6 core questions cleanly.
- **KV Cache & Real Spend**: Pinning the static prefix lifted prefix cache hit rates to **`78.6%`** on short chats and **`58.5%`** on 72-turn `7K` conversations. All 119 requests combined (`257,525` input tokens with `136,448` cached; `5,409` output tokens) cost **`0.15–0.29` RMB**—translating to roughly `0.04–0.08` RMB per 100 short turns and `0.48–0.97` RMB per 100 deep `8K`-history turns.

## 5. Thinking Effort Benchmarks (Off / Low / High / Max) 242 Calls Behind Our Three-Timescale Config

With the context budget settled, the remaining decision was how much reasoning (`Off` / `Low` / `High` / `Max`) actually pays off across chat, daytime memory extraction, and nightly reflection. We ran **242 live DeepSeek Flash calls** (152 initial sweep calls + 90 targeted High vs. Max trials):

![Figure 4 Thinking-effort benchmark comparison and final three-timescale production configuration](/images/digital-man-thinking-timescales.png)

Four concrete lessons emerged:

### 1. High Thinking in Text Chat Costs +0.35s and Pays Off—But Can't Replace Memory Versioning

Across 24 paired chat prompts, `Off` posted a `1.203s` median (`2.315s` p95) versus `1.559s` median (`3.076s` p95) for `High`—an extra `0.35s` that feels completely natural behind a typing indicator. Blind casual-chat preference was nearly tied (Off 5, High 4, Tie 3), while objective accuracy jumped from `5/12` to **`9/12`**, with math and date reasoning jumping from `0/4` to **`4/4`** (`Low` also scored `4/4`).

Yet one counterexample kept us grounded: on a **false-premise trap** ("which year did you move from Ningbo to Hangzhou?" after Ningbo had been corrected as a slip), `Off`, `Low`, and `High` all took the bait. Strong reasoning helps calculate dates, not untangle unversioned memory state.

### 2. Daytime Extraction: The `max_tokens` Truncation Trap Favors High Over Max

Because DeepSeek counts reasoning tokens and final JSON output against the **same `max_tokens` cap**, a `3,000`-token ceiling caused High extraction to truncate empty `2/12` times; raising the cap to `6,000` reached `12/12`.

In a 20-case head-to-head stress suite at `8,192` tokens (multi-hop moves, third-party mentions, temporary states, and co-created nicknames):
- **High (`8,192`)**: `17/20` first pass → **`20/20`** after fixing two overly rigid validator checks; median **`8.95s`**, **`0` truncations**, `34,103` reasoning tokens;
- **Max (`8,192`)**: `16/20`, median `14.92s`, **`4/20` truncations**, `75,264` reasoning tokens.

Expanding Max to `16,384` solved all four truncated cases (`4/4`), but median latency spiked to **`34.29s`** (`51.23s` max, burning `11,218` reasoning tokens on one multi-hop relocation)—a clear backlog risk for serialized per-conversation background queues.

### 3. Nightly Reflection: Max Adds 0.7s Offline for Pennies a Month

For off-peak nightly reflection (20 runs each, `4,096` cap), **Max beat High at `19/20` vs. `18/20`** (`3.17s` vs. `2.47s` median, `0` truncations) and preserved subtle two-part relationship rules ("just listen when I vent about work, give blunt critique on fiction drafts") in `2/2` repeats versus `1/2` for High. All 20 Max runs cost `0.049–0.099` RMB—about **`0.07–0.15` RMB per month** running once nightly.

### 4. Evaluate Models Separately from Validators

Replaying the exact same 80 saved raw model responses after loosening two over-strict validator rules lifted pass rates substantially without calling the model again. Keeping raw outputs and testing validators independently prevents blaming the model for rule-layer bugs.

Together, those findings locked in our **Three-Timescale production configuration**, backed by an automatic one-tier downgrade retry (`Max → High → Low → Off`) on truncation or parse errors that never advances the memory cursor on failure:

| Workload | Thinking Tier | Output Cap | Core Trade-Off |
| :--- | :--- | :--- | :--- |
| Live voice call | `Off` | 1,200 tokens | Protect time-to-first-audio and crisp barge-in |
| Text chat (Web / QQ) | `High` | 2,048 tokens (`8K` history / `16K` cap) | Trade +0.35s for reliable time math and long-thread grounding |
| Daytime incremental extraction | `High` | 8,192 tokens (auto-bumps to `16,384` if Max) | Zero truncations and fast queue turnaround |
| Nightly reflection / weekly review | `Max` | 4,096 tokens | +0.7s offline for highest rule fidelity at pennies per month |

Inside the admin Turn Inspector, every turn logs its routing path, recalled memory count, thinking tier, raw output versus sanitized bubbles, and full prompt snapshot for continuous auditing:

![Figure 5 Dark-mode Turn Inspector showing routing trace, memory recall, thinking tier, raw vs sanitized bubbles, and prompt snapshot](/images/digital-man-ui-admin-inspector.png)

## 6. Three Practical Takeaways for Stateful Agent Engineering

Looking back across both articles—from the minimal monolith to 361 live memory and reasoning benchmarks—three lessons outlast any single model or framework:

1. **A memory system's ceiling is set by how cleanly it retracts mistakes, not how clever its retrieval looks**: Whether a correction cascades through summaries, impressions, hooks, and proactive queues determines whether a long-lived agent grows wiser or maddeningly stubborn.
2. **Measure budgets and thinking tiers on one table instead of guessing**: Prefix caching makes an `8K` foreground window remarkably cheap, while voice, chat, incremental extraction, and nightly reflection live on completely different latency-versus-accuracy curves.
3. **Separate model inference from state ledgers and validators in your observability**: Just as 98 logged turns exposed harness rigidity in Part 1, replaying 80 raw outputs exposed validator bugs here. Honest telemetry turns guesswork into steady engineering progress.
