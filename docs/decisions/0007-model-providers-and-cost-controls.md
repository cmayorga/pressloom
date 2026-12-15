# ADR-0007: Pay-per-use model providers and cost controls

## Decision

- **Text:** Nebius Token Factory (an OpenAI-compatible API), through LangChain in `packages/model-router`. Steps ask for a profile (`WRITING`, `REASONING`, `FAST`), and each profile maps to a model id in the environment.
- **Images:** RunPod public endpoints, paid per image.
- **Costs:** every call is stored in `model_usage` with tokens and cost. Three limits apply:
  - a cap per generation batch (`GENERATION_JOB_CAP_USD`);
  - a cap per image (`IMAGE_JOB_CAP_USD`);
  - a daily budget across all workflows (`DAILY_BUDGET_USD`).

  A budget guard aborts a run that passes its cap.

## Why

- Pay-per-use keeps a small site's AI bill at a few dollars a month, with no idle GPUs.
- Profiles decouple the pipeline from specific models, so models can be swapped in configuration.

## Consequences

- Without credentials the adapters report `NOT_CONFIGURED`; nothing is simulated.
- Model output is untrusted: it is validated with Zod, retried once on a format error, and rendered as text.
