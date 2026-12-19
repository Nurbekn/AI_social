# GPT Integration

## Strategy
- Subscription-first.
- Official Sign in with ChatGPT integration.
- Local Node.js SDK.
- OAuth with user consent.
- No automatic paid fallback.

## Security
- AES-256-GCM credential encryption.
- Encryption key stored in OS keyring.
- No OAuth credentials exposed to frontend.
- Separate Codex and GPT authentication.

## Pending
- GPT quota protection.
- Atlas conversation integration.

## Verification
- Local ChatGPT session connected with plan usage enabled.
- Model discovery returned `gpt-6.2-sol`.
- A short Uzbek Atlas response was generated with `gpt-6.2-sol`.
- OAuth client configuration is shared by the probe and GPT provider.
- GPT provider is registered in Model Router with a six-request hourly internal limit.
- Owner confirmed the 50% usage setting and disabled extra credits before local provider activation.
- Refactored probe reconnected and listed models without starting inference.
