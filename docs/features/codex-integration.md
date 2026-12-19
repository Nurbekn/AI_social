# Codex Integration

## Runtime
- Local Codex CLI 0.177.4
- ChatGPT authentication
- App Server
- JSON-RPC over stdio
- Generated TypeScript protocol

## Policies
- Subscription-first.
- 50% personal quota reserve target.
- No paid fallback.
- No unrestricted shell execution.
- Code modifications require owner approval.
- Do not inherit backend secrets.

## Verification
- CLI installation: passed.
- ChatGPT login: passed.
- App-server availability: passed.
- RPC handshake: passed.
- Rate limit discovery: passed.
- Inference: pending.

## Quota integration

- ChatGPT Plus authentication verified.
- App-server handshake verified.
- Real 5-hour and weekly quota discovery verified.
- Owner reserve target: 50%.
- Initial task start threshold: 45%.
- Block unknown quota or possible paid usage.
- Check all relevant quota windows.
- Expose sanitized quota information.
- Share concurrent quota checks.

## Pending

- NestJS integration test.
- Persistent runtime.
- Agent task execution.
- Task concurrency control.
- Sandbox and approval enforcement.
- Audit logging.
