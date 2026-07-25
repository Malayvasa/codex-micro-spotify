# Beginner README Design

## Audience

The README is for a Codex Micro owner who has never seen this project before.
They may not know what a Codex plugin is, where Spotify's Developer Dashboard
lives, what a Client ID does, or what should happen after each command.

## Goal

Help that reader go from the GitHub page to a working Spotify-controlled
ambient ring without needing background from the project's development.

## Chosen structure

1. Open with a plain description of the visible result.
2. Show a short setup map so the reader knows what they are about to do.
3. List requirements with a concrete way to check each one.
4. Give copy-and-paste plugin installation commands.
5. Walk through Spotify Developer app creation click by click.
6. Explain how to connect Spotify from a new Codex task.
7. Show the three everyday commands: start, status, and stop.
8. Explain expected behavior in ordinary language.
9. Put troubleshooting immediately after usage.
10. Keep privacy, technical behavior, development, and attribution near the
    bottom for readers who need them.

## Copy rules

- Assume no knowledge of this repository or its development history.
- Remove comparisons with `codex-micro-light` and other lighting plugins.
- Define unfamiliar terms at the point where the reader encounters them.
- Prefer exact commands and exact UI labels over summaries.
- Tell the reader what success looks like after installation, authorization,
  and startup.
- Keep the required redirect URI exact:
  `http://127.0.0.1:43819/callback`.
- State that users need their own Spotify Developer app and Client ID, but not
  a Client Secret.
- Preserve the macOS-only scope and the unofficial hardware compatibility
  warning.

## Verification

Automated tests will require the exact installation commands, redirect URI,
beginner section order, success checks, and absence of the removed
`codex-micro-light` comparison. The repository validator and full test suite
must pass before the README is pushed. The final GitHub page will be read back
after publishing.
