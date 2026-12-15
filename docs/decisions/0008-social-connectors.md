# ADR-0008: Social networks as connectors

## Decision

`packages/social` defines a `SocialConnector` per network:

- the integration it needs and the social-kit text it uses;
- `post`, with resumable steps (Facebook posts the photo, then the link comment);
- `permalink` and `metrics`.

The social worker owns everything common to all networks:

- one `social_posts` row per story and network, claimed before calling the network;
- retries for transient errors, and a manual "Retry" when the outcome is unknown;
- metrics refreshed every six hours.

`SOCIAL_AUTOPOST` lists the networks that post automatically when a story is published.

## Why

- Adding LinkedIn, X, TikTok or YouTube should not touch the posting flow or its guarantees.

## Consequences

- A new network is a connector, an integration entry and a value in the `SocialNetwork` enum.
- Video-first networks (TikTok, YouTube Shorts) wait for the video newscasts on the roadmap.
