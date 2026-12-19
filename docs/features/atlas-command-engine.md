# Atlas Command Engine

Atlas conversations use `POST /api/atlas/plan`. The authenticated owner message is parsed before the conversational model is called. The backend records the turn and its execution receipt under the request ID. Replaying the same completed request returns its receipt. A request ID bound to another message or conversation is rejected.

## Commands

| Request | Outcome |
| --- | --- |
| `Tizim holatini ko‘rsat`, `Bugungi vazifalarni ko‘rsat`, `Show providers` | Read stored state, including scheduler status, provider funding configuration, observed-reserve support and local request counts. |
| `Show agent Atlas`, `Show memory Copywriter`, `Show prompt revisions Atlas` | Inspect agent metadata, agent-scoped memory or version history. |
| `Assign Copywriter: Draft a post from the attached brief` | Queue an internal text task. Include a supported input reference in a workflow request when an earlier result is needed. |
| `Plan workflow: Compare the evidence and prepare a briefing` | Save a validated plan for the owner to start. Use `Run workflow: …` to queue the plan immediately. |
| `Show workflow <id>`, `Pause task <id>`, `Retry task <id>` | Inspect results and blockers or control eligible tasks. |
| `Prepare content for opportunity <id> on Telegram in Uzbek`, `Imkoniyat <id> uchun Telegram kontentini o‘zbekcha tayyorla` | Queue draft preparation from a reviewed opportunity. Select Telegram or Instagram and Uzbek or English independently. In the Uzbek command, use `inglizcha` for English. |
| `Prepare a visual brief for draft <id>`, `Vizual brif tayyorla <id>` | Queue Designer for a saved draft. Repeat to regenerate the brief. |
| `Regenerate the image prompt for draft <id>`, `Rasm promptini qayta tayyorla <id>` | Regenerate only the image prompt in the current visual brief. |
| `Generate image for draft <id>`, `Regenerate image for draft <id>` | Prepare an image from the current visual brief using verified image entitlement and quota. |
| `Render a local graphic for draft <id>`, `Show image assets for draft <id>` | Attach a local template graphic or inspect image history. The result links to Content Studio. |
| `Show drafts`, `Edit draft <id> v2: <replacement>`, `Render draft for <brand label>: <topic>` | Inspect or edit a stored draft, or invoke the existing copywriter, designer and renderer to create a local draft. |
| `Improve prompt Atlas: <instruction>` | Generate a prompt proposal. |
| `Activate prompt Atlas: <replacement>`, `Rollback prompt Atlas v2` | Create an approval against the current revision. An approved rollback creates a new revision from the archived text. |
| `Emergency stop`, `Resume publishing`, `Set mode Copilot`, `Set automatic publishing on` | Stop immediately or request an approval for a publication policy change. All revision, mode and environment checks apply at execution. |

Missing targets and ambiguous schedules produce a clarification. Publication, removal of published content, outreach activation and provider funding changes are unavailable through Atlas commands. The conversation model can discuss unsupported requests without executing them. Agent runtimes retain their existing restricted metadata tool. The legacy command proposal and confirmation endpoints remain available for existing clients.

## Scheduling

`Ertaga soat 10:00, 14:00 va 18:00 da uchta post tayyorla` queues three internal copywriting deliverables. Append `: <topic>` to give them a topic. `Har kuni ertalab trendlarni tekshir` schedules the existing research collector daily at 09:00. Recurrence creates the next occurrence after a known outcome and skips missed occurrences. Cancel an eligible occurrence to end the series. `Move schedule <id> to YYYY-MM-DD HH:mm` changes the next execution of a supported research or agent job.

`Ertaga avtomatik post chiqmasin` records a publication blackout for the next owner-local day and cancels waiting automatic publication jobs in that window. The publication service checks blackouts both when accepting new automatic schedules and before dispatch. The schedule receipt includes the operating mode, timezone and scheduler flag. The owner timezone defaults to `Asia/Tashkent`.

## Workflow execution

`WorkflowPlan`, `WorkflowTask` and `WorkflowEvent` hold the objective, selected agents, dependency keys, eligible prior run references, acceptance criteria, priority and transitions. Plan validation rejects duplicate keys, cycles, missing dependencies, inactive agents and input runs outside the supported scope. Plans have at most eight tasks, three dependencies and three explicit prior runs per task. A dependency is satisfied only by an accepted result. Its artifact and structured handoff enter downstream context as bounded, untrusted data.

The existing scheduler claims up to two independent tasks across workers using a short PostgreSQL transaction and leases. The existing agent runtime stores execution attempts and output. Atlas reviews the persisted output against the requested deliverable and criteria through the Model Router, with one automatic revision at most and eight claims per task across execution and review. A lease expiry recovers a persisted deliverable into review or records an interruption for owner inspection. The dispatcher retains the artifact when a review is deferred. No workflow task can dispatch a publication or mutate application settings.

The conversation shows persisted receipts, approval decisions, task and agent assignments, blockers, events, and artifacts on inspection. Pausing and cancellation are available before a claim. A running inference request and externally dispatched publication follow their respective recovery rules.


For opportunity production, the workflow card shows task progress, review feedback, scheduler and emergency-stop blockers and actual draft status. The saved draft links to its editor in Content Studio. The Market Intelligence shortcut prefills an Uzbek request for the opportunity's channel, defaulting to Telegram for general opportunities. The owner can edit the command before sending.


Creative preparation uses the durable scheduler and Atlas review. The workflow card shows its task status, blockers and a link to the draft's visual brief editor. See [Creative Engine](creative-engine.md).

## Creative Studio project commands

Use a project UUID with these commands. Atlas queues a durable workflow and reports its saved state. The resulting workflow card links to Studio for review and edits.

| Purpose | English | Uzbek |
| --- | --- | --- |
| List projects | Show content bank | Content bankni ko‘rsat |
| Project status | Show creative project ID | Studio loyihasini ko‘rsat ID |
| Carousel plan | Plan carousel ID | Carousel tayyorla ID |
| Local export | Render creative project ID | Videoni qayta montaj qil ID |
| Highlight candidates | Find video highlights ID | Podkastdan klip tanla ID |
| Translation | Translate video transcript ID | Video matnini tarjima qil ID |
| Original short | Plan short video ID | Qisqa video rejasini tayyorla ID |
| Improve one slide | Improve carousel slide 3 ID | Carousel slaydini yaxshila 3 ID |
| Local transcription | Transcribe source video ID | Video transkriptini tayyorla ID |

Use `Cancel task ID` or `Vazifani bekor qil ID` with a task UUID. Video and carousel rendering do not select a paid provider. Owner review and editing of cue windows, source rights, selected crops and project assets take place in Studio. Existing draft, image and visual brief commands remain supported.

For an owner idea, use `Prepare draft for brand BRAND_ID on telegram in Uzbek: TOPIC` or `G‘oyadan qoralama tayyorla BRAND_ID telegram uz: TOPIC`. Adapt existing copy with `Adapt draft DRAFT_ID for brand BRAND_ID on instagram in English` or `Qoralamani mosla DRAFT_ID BRAND_ID instagram en`.

## Task 05.8 operational commands

Atlas recognizes `Agentlarimni ko‘rsat`, `Bugungi vazifalarni ko‘rsat`, `Research Agentga AI yangiliklarini o‘rganishni topshir` and `Nega vazifa bajarilmadi?` directly. A publication draft, image or carousel request with an ambiguous reference asks for the relevant brand, opportunity, draft or project ID. Planner reads real jobs and workflow tasks for the selected owner-local day. Automation displays the scheduler and publication flags from the authenticated backend.

## Task 06 Office commands

Office commands use the existing typed owner action dispatcher. Atlas can inspect agent activity, the owner-local agenda, reserve contents, saved reports and Inbox items, and schedule or pause authorized internal responsibilities. Brand configuration is revision-checked and a brand proposal requires explicit owner approval before creating Brand DNA. See the [Office operating guide](operations-engine.md#atlas-commands) for Uzbek and English commands, recurrence rules and publication boundaries.

## Task 07 Growth commands

Use `Show growth report for BRAND`, `Auditoriyamiz nimaga qiziqyapti? BRAND`, `TechTunez uchun bir oylik growth strategiya tuz`, or `Propose hook experiment for BRAND on telegram`. Atlas resolves the brand and retrieves stored evidence. Strategy and experiment requests create proposed records. `Prepare community reply SIGNAL_ID` uses the brand's response policy and creates a local draft, and `Accept feedback opportunity SIGNAL_ID` records explicit owner review for Content Bank.

Schedule `growth-review`, `growth-analytics` or `growth-experiments` through the existing `schedule office` command. The worker writes structured growth reviews to Inbox and uses recorded metrics and feedback in operational reporting.

## Task 08 desktop operations

Atlas can report database connectivity and the latest applied migration with `show system status` or `tizimni tekshir`. The same conversation can resolve “Endi shunga rasm tayyorla” from the preceding completed draft preparation or explicit draft inspection. This path invokes local graphics. A conversation without a verifiable draft receives a clarification. Automatic work can be paused and resumed with the existing bilingual commands.
