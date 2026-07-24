---
name: spotifylights
description: Set up, start, inspect, stop, or reset Spotify album-color lighting on the Codex Micro outer ambient ring. Use when the user says Spotify lights, wants their currently playing album color on a Codex Micro, or invokes $spotifylights with setup, start, status, stop, or reset.
---

# Spotify Lights

Run commands from the directory containing this file:

```bash
scripts/spotify-lights setup --client-id SPOTIFY_CLIENT_ID
scripts/spotify-lights start
scripts/spotify-lights status
scripts/spotify-lights stop
scripts/spotify-lights reset --yes
```

Run hardware commands outside the command sandbox with user approval. Never
print the Client ID together with an authorization code, access token, refresh
token, PKCE verifier, or Keychain result.

Use `setup` when authorization is missing or revoked. Tell the user to create a
Spotify Developer app and register this exact redirect URI:

```text
http://127.0.0.1:43819/callback
```

The setup flow uses PKCE and requires only the Spotify Client ID. It stores the
refresh token in macOS Keychain. Do not ask for a Client Secret.

Treat the ambient ring as device-global. `start` owns it until `stop`. Starting
twice is safe. Stopping an inactive session is safe and clears the ring.
`reset --yes` removes local Spotify authorization and must run only after the
user explicitly asks to disconnect or reset.

After `setup`, report whether Spotify authorization and the hardware light
check succeeded. After `start`, report the track, album, and detected color.
After `status`, report setup state, worker state, track, album, color, last
successful update, and sanitized error. After `stop`, confirm that the worker
ended and the ambient ring was cleared.

The worker polls Spotify every second, preserves the detected hue, boosts HSV
saturation by `1.5` and brightness by `1.2`, and runs the color as a firmware
snake at speed `0.85`. It reasserts the ring every 750 milliseconds and keeps
the last valid album color while playback is paused.

If setup reports a missing HID binding, direct the user to install or update
Work Louder Input and confirm that ChatGPT shows the Codex Micro as connected.
