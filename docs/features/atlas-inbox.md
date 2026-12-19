# Atlas Inbox & Proactive Intelligence

Inbox reads the authenticated persistent Office Inbox and retains the existing publication recovery surface. Each recorded item has a priority, origin, reference, creation time, next action and optional evidence. Owner actions support unread, read, acknowledged, resolved and archived states plus a bounded snooze. Atlas can summarize the highest-priority open items and inspect an item by ID.

The local worker checks recent workflow failures and deferrals, unavailable dependencies, uncertain or failed publication attempts, repeated source failures, provider cooldowns, reviewed opportunities and pending approvals. Alert keys deduplicate the same recorded event or condition. Critical publication outcomes require owner reconciliation through the existing publisher. Report and calendar items are saved atomically with completion of the corresponding scheduled job.

Daily briefings and weekly reviews use persisted operational records with no required inference. Weekly reviews include agent observations, known blockers, evidence-backed recommendations, recorded performance and proposed measurable experiments when measurements exist. Atlas and Inbox show the same stored report. The report detail retains evidence references for inspection.
