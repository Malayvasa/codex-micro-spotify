# Codex Micro Spotify

Turn the outer ring on a Work Louder Codex Micro into a vivid Spotify
album-color snake.

`codex-micro-spotify` is a self-contained macOS Codex plugin. It connects to
your own Spotify Developer app, reads only your currently playing track,
extracts the album artwork's dominant color, boosts its saturation and
brightness, and spins it around the ambient ring.

It does not require `codex-micro-light` or another lighting plugin.

> [!IMPORTANT]
> This is an unofficial, experimental integration. It uses a private Codex
> Micro HID command that could require a compatibility update after a ChatGPT,
> Work Louder Input, or firmware release.

## Requirements

- macOS
- A Work Louder Codex Micro connected to the Mac running Codex
- ChatGPT desktop with the Codex Micro shown as Connected
- The Codex CLI on `PATH`
- Node.js 20 or newer
- [Work Louder Input](https://worklouder.cc/pages/software) installed
  (recommended, and used as a fallback HID runtime)
- A Spotify account and access to the
  [Spotify Developer Dashboard](https://developer.spotify.com/dashboard)

## 1. Install the plugin

Add this repository as a Codex plugin marketplace:

```bash
codex plugin marketplace add Malayvasa/codex-micro-spotify
codex plugin add codex-micro-spotify@codex-micro-spotify
```

Restart the ChatGPT desktop app and begin a new Codex task so the
`$spotifylights` skill is available.

## 2. Create your Spotify Developer app

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Create an app. Choose the Web API when Spotify asks which API you plan to
   use.
3. Open the app settings.
4. Add this exact Redirect URI:

   ```text
   http://127.0.0.1:43819/callback
   ```

5. Save the settings.
6. Copy the app's **Client ID**.

Use the numeric loopback address exactly as shown. Do not replace it with the
`localhost` alias. You do not need the Client Secret.

## 3. Connect Spotify

In a new Codex task, ask:

```text
$spotifylights Set up Spotify Lights with Client ID <your-client-id>.
```

Codex runs the local setup command, opens Spotify in your browser, and waits
for you to approve `user-read-currently-playing`. Setup then flashes a
two-second Spotify-green snake to verify the hardware.

The flow uses Authorization Code with PKCE. The Client ID is stored in a
private local config file and the refresh token is stored in macOS Keychain.

## 4. Run the lights

Ask Codex:

```text
$spotifylights Start my Spotify lights.
$spotifylights Show my Spotify Lights status.
$spotifylights Stop my Spotify lights.
```

Or run the bundled command from the installed skill directory:

```bash
scripts/spotify-lights start
scripts/spotify-lights status
scripts/spotify-lights status --json
scripts/spotify-lights stop
```

To disconnect Spotify and remove local authorization:

```text
$spotifylights Reset and disconnect my Spotify account.
```

The destructive CLI form requires explicit confirmation:

```bash
scripts/spotify-lights reset --yes
```

## How the ring behaves

- Spotify is checked every 1,000 milliseconds.
- Unchanged tracks reuse the downloaded artwork and detected color.
- The detected hue is preserved.
- HSV saturation is multiplied by `1.5`.
- HSV brightness is multiplied by `1.2`.
- Both values are capped at 100%.
- The firmware snake runs at speed `0.85`.
- The ring is reasserted every 750 milliseconds so normal Codex repainting
  does not immediately replace it.
- Pausing Spotify keeps the last valid album color.
- Stopping Spotify Lights clears the ambient ring.

The outer ring is device-global. While Spotify Lights is running, it owns that
ring; Agent-key task lights remain separate.

## Privacy and security

- Spotify credentials never enter the Codex Micro.
- Setup requests only `user-read-currently-playing`.
- The desktop PKCE flow does not use or store a Client Secret.
- The refresh token is stored in macOS Keychain.
- Access tokens exist only in worker memory.
- Status and logs never include OAuth codes, token values, or PKCE verifiers.
- Album artwork is downloaded to a protected temporary directory, converted
  locally, and deleted immediately.
- There is no cloud service or project-owned analytics endpoint.

## Troubleshooting

### Nothing lights up

1. Confirm the Codex Micro is connected in ChatGPT settings.
2. Confirm the device is on Layer 1.
3. Install or update Work Louder Input.
4. Confirm ChatGPT has macOS Input Monitoring permission.
5. Run `$spotifylights Stop my Spotify lights`, then start it again.

### Spotify says the redirect URI is invalid

The URI in the Spotify Dashboard must match this value exactly:

```text
http://127.0.0.1:43819/callback
```

### Setup reports that the callback port is busy

Quit the process using TCP port `43819`, then run setup again. The local
callback server exists only while authorization is in progress.

### Authorization was revoked

Run `$spotifylights Set up Spotify Lights` again with the same Spotify Client
ID.

### The color does not change instantly

The normal upper bound is approximately one Spotify poll plus artwork download,
local conversion, color extraction, and one HID write. Spotify rate limiting
or a temporary network failure can extend that delay; the last valid color
remains visible.

## Update or remove

Refresh the marketplace and reinstall the latest plugin version:

```bash
codex plugin marketplace upgrade codex-micro-spotify
codex plugin add codex-micro-spotify@codex-micro-spotify
```

Use the Codex Plugins screen to uninstall the plugin. Before uninstalling, run
`$spotifylights Reset and disconnect my Spotify account` if you also want to
remove its Keychain authorization.

## Develop

Run the hardware-free test suite and repository validator:

```bash
node --test test/*.test.cjs
node scripts/validate.cjs
```

Automated tests never contact Spotify, macOS Keychain, or real HID hardware.
Real-device release testing is intentionally manual.

## License and attribution

Codex Micro Spotify is MIT licensed.

The minimal ambient-ring HID transport is derived from
[pejmanjohn/codex-micro-light](https://github.com/pejmanjohn/codex-micro-light)
v0.1.1 under its MIT license. The vendored MMCQ color quantizer retains its
upstream MIT notice under `scripts/vendor/`.

Codex, Codex Micro, ChatGPT, Spotify, Work Louder, and related marks belong to
their respective owners. This project is not affiliated with or endorsed by
OpenAI, Spotify, or Work Louder.

