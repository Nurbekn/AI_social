# Technical Agent

## Responsibilities
- Code review.
- Bug investigation.
- System diagnostics.
- Security auditing.
- Performance analysis.
- Approved code repair.

## Execution policies
- Subscription-first.
- Check quota before every execution.
- Protect owner's 50% reserve target.
- No automatic paid fallback.
- Restricted filesystem access.
- No automatic code modifications.
- Preserve V1.

## Initial verification
- Isolated sample review script created and syntax checked.
- Structured execution event parser implemented.
- Execution is bounded to 120 seconds.
- First live run did not complete; it ended with `Technical Agent test failed`.
- Quota after the run was 40% in the 5-hour window, below the 45% start threshold.

## Pending
- Diagnose and complete the live smoke test when quota permits.
- Sandbox boundary tests.
- Persistent app-server runtime.
- Repository access allowlist.
- Approval integration.
- Audit logging.
- Cancellation and task persistence.
