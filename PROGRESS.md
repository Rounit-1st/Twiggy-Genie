# Release checks

| Component | Verified behavior |
| --- | --- |
| Catalog | 120 restaurants and 3,000 dishes across six cities |
| MCP | Authentication, initialization, discovery and all eight tools |
| Checkout | Dietary restrictions, allergen filtering, spending limits, preview expiry and replay protection |
| Browser | Cart and checkout in Chromium at 390 px and 1366 px |
| Docker | Non-root container served the UI and issued an evaluation token |

## Evaluation

The offline assistant passed 35 of 40 cases. With Gemini enabled, 31 passed and 25 used the offline fallback. Neither final run detected a constraint violation. The [evaluation notes](README.md#verification) explain how the checks handle fallback responses and unavailable dishes.

## Open work

- Repeat the live evaluation with enough API quota to measure model performance separately.
- Review the automated checks for valid refusals that use different wording.
- Verify HTTPS and persistent storage on the deployment host.
