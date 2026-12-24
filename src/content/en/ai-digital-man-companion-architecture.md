---
title: From Chatbox to Living Companion Architecture of a Stateful AI Digital Human
excerpt: Architectural trade-offs behind building a stateful AI digital companion, covering its minimal monolithic core, dual isolation boundaries, disciplined open-source review, harness-first orchestration, autonomous life loop with pacing gates, and brain-body decoupling for voice and 3D.
---

Over the past two years, many engineers have tried building an "AI companion" or "digital human" as a side project. Wiring an LLM API into a chat bubble, pasting in a persona prompt, and attaching a TTS endpoint takes half a day. Yet after three days of real conversation, the novelty almost always wears off.

The cracks are familiar. Every visit asks you to start a "New Chat", scattering shared history across disconnected threads. When you stop typing, the character freezes as if unplugged. Once you add web search, reminders, and image galleries, the voice quickly slides back into an overly eager customer-support agent that speaks in neat bullet points and formal periods.

Recently I built a personal stateful AI digital human Agent project from scratch (its first persona is named Lin Zhixia). The goal was explicit from day one: **not a thin Q&A wrapper and not a cron-driven RSS broadcast bot, but a continuously running digital companion with her own daily rhythm, curiosity, and social restraint.** We held ourselves to one plain acceptance test: after chatting casually for a week, do you still feel like opening your phone like you would with an old friend and asking, "What were you up to today?"

This post focuses on **system architecture, product boundaries, open-source trade-offs, harness-first dialogue orchestration, background life loops, and multimodal/3D decoupling**, intentionally keeping low-level code details light. The deeper long-term memory refactoring inspired by Anthropic / Claude agent memory engineering—along with our context budget and reasoning-effort benchmarks—will be covered in the follow-up article.

## 1. Four Architectural Boundaries Minimal Core, Deep Brain

For a solo-driven long-term project, two traps sit at opposite ends. One is over-building infrastructure on day one—spinning up Redis, message brokers, separate vector clusters, and heavy local model containers before the companion even feels alive. The other is cutting data-model corners early, only to face a painful rewrite once multi-user isolation, multiple personas, or multimodal channels arrive.

We locked four non-negotiable boundaries before writing business code:

1. **Monolith first, capability-decoupled ports**: A single Python / FastAPI process serves the Vue 3 frontend bundle, streaming chat, QQ Bot gateway, and background life loop. PostgreSQL handles relational state, text/vector search slots, `SKIP LOCKED` leased jobs, and an idempotent delivery outbox—no extra middleware. LLM reasoning, vision, embeddings, and optional cloud speech sit behind swappable ports, keeping memory footprint small on modest hosts. If real-time voice concurrency later warrants splitting web and worker processes, a role switch splits the exact same codebase.
2. **One relationship, one continuous thread**: There is no "New Conversation" button. A database constraint on `(account_id, agent_id)` guarantees that one user and one persona share a single lifelong timeline. Refreshing the browser, switching between QQ on mobile and the desktop web console, or stepping into the 3D voice stage all write to and read from the same continuous thread.
3. **One bot per persona, dual logical isolation in one database**: Anticipating future personas with distinct styles, the system avoids mid-thread "skin swapping." Each bot entry binds strictly to one persona, while all private messages, memories, hooks, and user images are scoped to `(account_id, agent_id)`. Meanwhile, the character's own public persona lore and public surfing diaries stay shared under `account_id IS NULL`. That creates a dual wall against leakage: **User B never hears User A's private stories, and Persona 2 never knows about a reminder promised by Persona 1**.
4. **Warm companion upfront, precise observability in back**: The chat UI hides every engineering knob—no token counters, prompt dumps, or tool logs. Behind the admin console, a dedicated dark-mode Turn Inspector records the exact persona slices, routing reasons, tool calls, and recalled memory sources for every turn, paired with a global kill switch that halts proactive outreach in one click.

Mapping those four boundaries onto a layered topology gives the overall runtime architecture below:

![Figure 1 Four-layer architecture and dual logical isolation of the AI digital companion](/images/digital-man-overall-architecture.png)

Two early details paid off immediately. First, **external browsing tools are strictly read-only and hold zero channel-sending credentials**, treating all scraped web pages as untrusted text so prompt injection cannot hijack outbound messages. Second, **messages are modeled from day one as independent bubble rows with structured multimodal parts**, making later support for images, stickers, and voice transcripts schema-stable.

The main companion frontend stays intentionally calm: a left-hand contact roster with one continuous thread per character, a unified multi-bubble timeline merging Web and QQ messages in the center, and a right-hand drawer presenting her public surfing diaries (objective notes paired with subjective takes), keeping every model knob out of sight:

![Figure 2 Live companion frontend showing the single-thread roster, cross-channel multi-bubble chat, and public surfing diaries](/images/digital-man-ui-companion.png)

## 2. Disciplined Open-Source Review Why None of Eight Popular Frameworks Was Adopted Whole

Before coding, I audited eight well-known open-source projects spanning QQ bots, agent memory, generative societies, desktop pets, and 3D avatars. After testing key modules and reading real issue threads, we made a deliberate call: **do not adopt any of the eight as a full Phase 1 framework.** Instead, keep only verified design boundaries and real-world failure cases inside our own clean monolith.

The guiding rule was separating three different forms of evidence that teams often conflate: **people installed it (stars/downloads) ≠ a mechanism works (code/unit tests) ≠ it improves long-term companionship.** High-star frameworks embed assumptions—single-owner permissions, unofficial protocols, or hourly life simulations—whose edge cases cost more to work around than writing a focused module ourselves.

| Project | What We Borrowed | What We Left Out | Architectural Reasoning |
| :--- | :--- | :--- | :--- |
| Aurabot | Separate accounting for reading, drafting, and delivery; never blindly retry uncertain sends; compute silence from real user timestamps | Unofficial OneBot path, single-owner budget model, and frequent cold openers | The hardest part of proactive messaging is knowing when *not* to speak |
| Tencent botpy | Official C2C and friend-event payload semantics and proactive opt-out handling | Stale SDK dependency and running a separate bot daemon | Integrating directly against current official webhook/WS specs inside FastAPI avoids a second runtime |
| Mem0 | Post-turn async extraction, deduplication, and user/agent scope checks | Replacing our primary source-of-truth ledger with an external extractor | Real user issues showed mutable attributes coexisting with stale values; slips, moves, and forgetting must be governed by our provenance-backed ledger |
| Generative Agents | Recency + relevance + importance retrieval cues and evidence-linked reflection | Hourly town-life schedule generation | A real companion should not invent fake hourly routines, and high importance must never override an invalidated fact |
| DSH Dafeiyu | Folding noisy backend events into stable UI states (`idle / browsing / thinking / speaking / sleeping`) | Native desktop overlay host and OS sleep recovery in Phase 1 | Stabilize text and web presence first; a shared state protocol makes desktop shells trivial later |
| Open-LLM-VTuber | Parallel synthesis with ordered playback and separating heard vs. unheard text on interruption | Full backend runtime and Live2D pipeline | Clearing server queues cannot recall audio already buffered in the browser; the client player must mute first and drop stale turn packets |
| Project AIRI | Independent controllers for mouth lip-sync vs. facial expressions, driven by played audio | Full app runtime and exaggerated default expressions | Channel separation ensures stopping speech does not wipe away an active smile |
| pixiv / three-vrm | Loading VRM models in Three.js with per-channel expression control | Assuming arbitrary GLB assets or third-party animations retarget cleanly | The sole formal Phase 3 dependency candidate, still gated on auditioning actual licensed character assets |

The biggest win from that review was collecting real production failure modes upfront—miscalculated silence windows accusing a user who replied 16 minutes ago of disappearing for 22 hours, proactive messages splitting a private chat into a stray session, and interrupted speech resetting an entire face to blank. Baking those counterexamples into our architecture boundaries prevented weeks of blind debugging.

## 3. The Turning Point Why We Fixed the Harness Before Touching Fine-Tuning

The first working prototype came together quickly: web chat, official QQ private and group chat, live web search, local image gallery, GIF frame inspection, and autonomous surfing diaries all ran end to end. Yet after a few days of real QQ chat, something still felt off. Despite all those tools, the character felt like a customer-support bot cosplaying as a twenty-something friend.

I briefly wondered whether general-purpose API models simply couldn't produce natural Chinese casual chat without local fine-tuning. Before touching weights, we inspected **98 real completed turns** stored in our local PostgreSQL database. The telemetry immediately exposed the real culprit:

- **Template-locked pacing**: Out of 98 turns, **70** split into exactly two bubbles, 23 into three bubbles, and only **4** replied with a single short bubble.
- **Hidden logic interference**: In 64 QQ group turns, **64/64** wrongly injected a "returning after being muted" prompt example, because group chat's default proactive-off state was misread as an explicit user mute.
- **Tooling outpaced social judgment**: Casual greetings still carried full web-search and gallery tool definitions. Asking for "just a sarcastic sticker, no text" triggered three tool hops and still appended text advising the user to long-press to save the image.
- **Background memory barely moved**: Across nearly a hundred turns, long-term facts accumulated only **1 entry**, while rolling summaries and pending hooks stood at **0**.

That evidence led to a pivotal architectural principle: **fix the Harness first (context slicing, social routing, action protocol, pacing gates, and feedback loops) before considering model fine-tuning.** Fine-tuning on top of a rigid harness only bakes robotic orchestration deeper into the system.

We rebuilt the dialogue harness around four targeted changes:

### 1. Sliced Persona Loading + Anti-AI IM Style Rules

Stuffing a multi-thousand-word persona bible—backstory, positive examples, negative anti-patterns, and diary rules—into every system prompt wastes tokens and causes models to accidentally echo forbidden phrases or repeat sample stories ("a ticket found inside a used book") as real events from today.

We introduced explicit runtime slices inside the persona specification:
- **Persistent core slice**: Identity, interaction priorities, and **only the single active familiarity tier** (`acquaintance` / `friend` / `confidant`);
- **0–2 dynamic positive examples, zero negative examples**: Anti-examples stay strictly in human review docs, and injected samples carry an explicit boundary forbidding reuse of sample events as real experiences;
- **Dedicated casual IM style constraints**: Banning clickbait summary tropes, three-item parallel lists, em-dashes, and rigid trailing wrap-up punchlines. Before tool snippets reach the model, clickbait hashtags are stripped and the character is nudged to share just **one vivid detail** in plain speech so the conversation breathes.

### 2. From Hardcoded Keywords to Cheap Social Routing + LangGraph Tool Loops

Tool triggering went through two pivots. Hardcoded keywords broke immediately on natural phrasing like "find something fun today." Switching to a LangGraph native Tool Calling loop (`plan_turn_impulse → agent_reason ↔ execute_tools → spontaneous_visual_enrich`) gave genuine semantic autonomy—including randomized cooldown impulses for attaching relevant images—without brittle regex triggers.

Yet running every casual "what are you doing" or "nvm, forget it" through full tool schemas made replies slower and overly eager. We settled on a two-stage split: an inexpensive deterministic **SocialTurnRouter** classifies casual banter, venting, comfort, topic closure, photo/sticker requests, and genuine lookup needs at near-zero latency, invoking a lightweight non-thinking classifier only for ambiguous follow-ups with prior context. Pure social turns take a fast path with **web tools completely unloaded**, while real lookup or discovery turns invoke the full LangGraph loop.

### 3. Inline Action Markers + `||` Multi-Bubble Protocol

Should the model emit strict JSON arrays to coordinate text, stickers, and images? Controlled comparisons showed JSON didn't always ruin phrasing, but it added extra output tokens, hurt streaming readability, and introduced brittle parse failures.

Instead, we paired natural prose with inline markers: `||` splits 1–3 short bubbles, `[sticker:speechless]` or `[image:1]` interleaves stickers and approved gallery images in any order, and sticker-only replies are first-class. A lightweight gateway sanitizer cleans stray em-dashes and unnecessary trailing periods on normal lines (keeping ellipses, punctuation with tone, and dry single-character replies) before streaming to Web SSE or pacing bubbles `0.8s–1.5s` apart on QQ.

### 4. Wiring Feedback Labeling Early into Turn Inspector

Rather than waiting for every feature to finish before building evals, we added thumbs-up/down ratings, issue tags, and "ideal reply" annotations directly inside Turn Inspector, then ran a 40-scenario × 5-turn regression suite (280 live model turns total).

Here is the end-to-end dialogue harness flow alongside the before/after metrics on our 8-turn paired conversation test:

![Figure 3 Online dialogue harness orchestration and tiered social routing workflow](/images/digital-man-dialogue-harness-flow.png)

Across the same 8-turn sequence (greeting, venting, sticker-only reply, portrait fetch, non-duplicate swap, comfort, and topic closure) on the same model, median time-to-first-visible-bubble dropped from **3.105s to 1.08s**, model calls fell from **16 to 10**, tool executions dropped from **8 to 2**, and total input tokens fell by **90.8%**. More importantly, when the user sighed "forget it," she simply replied "alright, let's leave it there" instead of launching a follow-up interrogation.

## 4. Life Between Conversations Dynamic Wakeups and Social Pacing Gates

If the dialogue harness governs how she talks, the background life loop governs whether she feels alive when nobody is messaging. The danger here is obvious: **turn proactive messaging into an hourly cron alarm, and users will mute the bot within three days.**

Our design principle fits in one sentence: **browse the world often to build real stories, but speak sparingly so you never intrude.** A single lightweight one-minute pulse scans leased PostgreSQL jobs (`FOR UPDATE SKIP LOCKED`), driving four distinct dynamic rhythms instead of fixed wall-clock alarms:

1. **Public Curiosity Surfing (randomized 4–8h intervals)**: Early RSS feeds leaned heavily on tech blogs, making a twenty-something companion talk like a developer newsfeed. We replaced that with a rotating deck of 16 everyday-life interest categories (80 topics spanning used bookstores, shop cats, late-night snacks, slow trains, and movie Easter eggs). Every surf entry writes a dual-column diary—**`objective_notes`** for verified source facts and **`subjective_take`** for her own casual reaction. Crucially, **70%–80% of surf entries never trigger a push**; they simply accumulate as lived context for the next time you ask what she read today.
2. **Post-Chat Curiosity Lookup (last message +20 min debounce)**: When a conversation touches a specific topic worth looking up, a debounced job schedules for 20 minutes after the last message. Every new reply pushes the deadline back; only after the chat truly winds down does the worker quietly look it up once and file a `private` note scoped solely to that user.
3. **Hooks and Event Care (strictly separating promises from soft check-ins)**: An explicit user promise ("remind me at 9 AM tomorrow to submit the form") is handled differently from casual evening care ("how did your afternoon demo go?", scheduled around 20:00–21:00). Evening care has its own toggle—turn it off at 19:55 and the 20:00 check-in cancels automatically—whereas explicit reminders bypass daily cooldowns so promises aren't silently swallowed.
4. **Source-Isolated Nightly Reflection**: During off-peak hours, the agent reviews private chats to update `(user × persona)` impressions and absorb cute user-shared GIFs into her sticker pack up to a cap. One strict boundary holds throughout: **private chats only shape that specific relationship; only the character's own public surfing can nudge her public interests**, preventing any single heavy user from pulling the persona off-center.

Every outbound candidate must pass one final rule: **the model only drafts content; deterministic code inside `SocialPacingGate` makes the last-second send/cancel decision.**

![Figure 4 Four dynamic background wakeups and six deterministic SocialPacingGate checks](/images/digital-man-lifeloop-pacing-gate.png)

Two small product details on top of this gate proved especially memorable:

- **Obedient in action, playful in tone**: When a user says "I'm swamped lately, don't message me proactively," the action layer obeys 100%—immediately setting `proactive_enabled = false`, saving a `mute_note`, and sending zero unsolicited messages. Yet the dialogue layer stays in character: she replies with a playful sulk, and when the user initiates again days later, she lightly teases them about being "busy" while still refusing to re-enable proactive pushes until asked.
- **Human-like media gallery lifecycle**: To keep storage lean on small servers, we dropped redundant three-copy image storage in favor of deduplicated compressed masters (≤500 KB JPG / ≤1 MB GIF) plus ≤30 KB thumbnails. Routine images older than three months are periodically reviewed for cleanup, while emotionally meaningful photos (such as a pet the user talked about) are distilled into durable text memories.

## 5. Decoupling Brain from Body From Text to Voice, Vision, and a 3D Stage

Many digital human projects stall because they dive into 3D rigging and low-latency audio pipelines first—ending up with an impressive avatar wired to a repetitive parrot. Our roadmap keeps capability goals distinct from parallel iteration: **make the text brain worth talking to first, then attach voice, vision, and 3D as swappable shells over the exact same brain.**

Three architectural choices enforce that decoupling:

1. **One continuous timeline across every modality**: Typing in web chat, sending a photo on QQ, talking hands-free on the 3D stage, snapping a webcam frame, or uploading a short video (sampled at 5% / 50% / 95% with duplicate-frame suppression) all feed into the same conversation turns—never a parallel voice-only history. Acoustic cues like laughter or sighs inform phrasing for the current turn only and never write directly into permanent user facts, preventing ASR mishearings from corrupting long-term memory.
2. **Segmented streaming speech with swappable profiles**: Speech engines run behind selectable profiles—local CPU (SenseVoice + MeloTTS / Kokoro), on-demand local GPU subprocess (Qwen3-TTS, auto-exiting after 60 seconds idle to free VRAM), or cloud streaming—falling back gracefully to text if audio fails. For casual spoken replies, the server emits a `speech.prefix` event as soon as the first stable sentence forms, trimming perceived wait time, while holding back tool turns or action-tagged bubbles until finalized so raw markup is never spoken aloud.
3. **Five independent layers on the 3D stage**: The 3D live stage drives a frontal 3D portrait (12 morph channels) in Three.js and supports temporarily loading local VRM or GLB avatars. The key architectural decision is channel isolation across five layers: local breathing/blinking baseline (L0), backend Presence state (L1), semantic expression/gestures (L2), audio-clock-locked mouth lip-sync (L3), and gaze tracking plus tap feedback (L4). When the user interrupts mid-sentence, the browser mutes immediately, releases *only* the mouth channel, cancels the server turn, and discards late audio packets by `turn_id`—leaving her natural gaze and expression intact.

![Figure 5 Brain-body decoupling across multimodal pipeline, 3D five-layer protocol, and four-phase roadmap](/images/digital-man-multimodal-3d-layers.png)

Inside the 3D live stage, the left pane drives the five-channel portrait (with local model swapping), the top-right displays the active speech profile (`SenseVoice · Qwen3 · GPU`), the transcript shares the exact same continuous conversation thread as the text chat, and the bottom bar gathers microphone, webcam snapshot, short-video sampling, mute, and barge-in controls:

![Figure 6 Live 3D portrait voice stage showing the layered avatar, shared continuous transcript, and multimodal call controls](/images/digital-man-ui-stage-3d.png)

## 6. Hidden Reefs After the Architecture Works Why the Next Post Focuses on Memory

With the monolith, dual channels, dialogue harness, life loop, and multimodal 3D stage working end to end, the architecture held up well in short interactions.

Yet as soon as we stretched evaluation across days, weeks, and 100+ turns, deeper cracks surfaced that architecture alone couldn't hide:
- Correcting "I work in Ningbo" to "actually Hangzhou" updated the fact table properly, but stale rolling summaries still carried Ningbo—and when a rephrased question ("where do I commute every day?") missed fact lookup, only the wrong city reached the model.
- Daytime extraction wrote `workplace` while nightly reflection wrote `work_city`, letting conflicting attributes coexist side by side.
- Casually mentioning "my colleague loves birdwatching at Xixi Wetland" queued a birdwatching proactive share aimed at the user themselves.
- How large should the foreground history budget really be (2.2K vs. 8K/16K with prefix caching)? And where does enabling reasoning (`low` / `high` / `max`) actually improve quality enough to justify the latency and token budget across chat, background extraction, and nightly reflection?

Right at that turning point, I dug into Anthropic / Claude's agent memory engineering work (Dreaming consolidation and Knowledge Wiki patterns) and ran over 360 live controlled model experiments to overhaul long-term memory, context budgets, and reasoning tiers. In the next post, we will unpack the real gap behind those "65% vs. 95% RAG replacement" claims and walk through the full memory refactor and benchmark findings.
