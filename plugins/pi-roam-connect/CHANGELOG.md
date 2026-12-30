# Changes

## [0.1.1]

- Use Pi Roam Connect throughout. The plugin ID is `edic.roam.connect`, the docs entry point is `edic.roam.connect:bootstrap`, and the tool namespace is `pi_roam_connect`.
- Local profiles now use `PI_ROAM_CONNECT_PROFILE` and `~/.pi-roam-connect/`. Upgrading from 0.1.0 requires switching plugin sources and either a new approval or an explicit local migration. Old sign-ins are not revoked automatically.

## [0.1.0]

- Request a non-owner Person with Viewer or Participant on specific things, subject to owner approval in Pi's native Inbox.
- Look up the local profile by request; receive session and conversation addresses without reading the transcript.
- Read the bootstrap guide, native Chord patterns and runnable examples from Pi's docs tools.
