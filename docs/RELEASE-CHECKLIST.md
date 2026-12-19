# AI OS V2 Release checklist

Only items verified by a successful targeted test or live check are marked complete. Build success alone does not certify product behavior.

## Atlas Director (0/5)
- [ ] Conversation and tasks
- [ ] Task assignment to agents
- [ ] Natural-language scheduling
- [ ] Prompt and model controls
- [ ] Confirmations for sensitive actions

## AI Configuration (0/5)
- [ ] Connect ChatGPT account
- [ ] Configure Gemini
- [ ] Per-agent model selection
- [ ] Primary and fallback model
- [ ] Quota and spending controls

## Creative Studio (0/5)
- [ ] Prepare posts
- [ ] Create and replace images
- [ ] Create carousels
- [ ] Edit video
- [ ] Save and publish posts

## Virtual Office (0/4)
- [ ] Live agent states
- [ ] Create agents
- [ ] CEO meeting
- [ ] Agent memory and prompts

## Telegram & Instagram (0/6)
- [ ] Connect channel and account
- [ ] Manual publishing
- [ ] Automatic publishing
- [ ] Reply to comments
- [ ] Telegram Bot Builder
- [ ] Instagram webhook delivery

## Intelligence & Growth (0/5)
- [ ] Market Intelligence
- [ ] Trend Radar
- [ ] Audience Intelligence
- [ ] Content Bank
- [ ] Live analytics

## System (2/6)
- [x] Frontend and backend build (`npm run build:all`)
- [x] Database migration (Audience Learning and Model Routing migrations deployed; readiness reports `20261217180000_model_routing_policy`)
- [ ] Automatic startup (systemd unit is enabled and currently running; boot-after-restart was not tested)
- [ ] Emergency Stop (implemented; end-to-end release test not run)
- [ ] Duplicate publication protection (implemented; live publish/retry test not run)
- [ ] Error handling (lazy-page and API error boundaries build; browser fault injection not run)

**2/36 release checklist items verified.** Backend automated suite passed: 22 suites, 69 tests. A fresh V2 backup was created and fully archive-validated before migration. Both pending migrations deployed successfully. `ai-os-v2` is running and `/web-ready` reports schema `20261217180000_model_routing_policy`. Browser and live provider/publication integrations were not release-tested.
