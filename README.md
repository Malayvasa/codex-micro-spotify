# Codex Micro Spotify

Codex Micro Spotify makes the outer light ring on your Work Louder Codex
Micro match the album you are playing on Spotify. It picks one strong color
from the album cover, brightens it, and sends it around the ring as a moving
snake.

You will set it up in four parts:

1. Install the Codex plugin.
2. Create a free app in Spotify's Developer Dashboard.
3. Connect your Spotify account.
4. Start the lights from a Codex task.

> [!NOTE]
> This is an unofficial macOS project. It talks directly to the Codex Micro
> lighting hardware, so a future ChatGPT, Work Louder Input, or firmware update
> may require a project update.

## What you need

Before installing anything, check that you have:

- A Mac. Windows and Linux are not supported.
- A Work Louder Codex Micro connected to that Mac.
- The ChatGPT desktop app with the Codex Micro showing as connected.
- The Codex CLI. Open Terminal and run `codex --version` to check.
- Node.js 20 or newer. Run `node --version`; the first number must be `20` or
  higher.
- [Work Louder Input](https://worklouder.cc/pages/software) installed. The
  plugin can use its hardware driver if ChatGPT's copy is unavailable.
- A Spotify account that can sign in to the
  [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).

Keep the Codex Micro connected throughout setup. The setup command checks the
board before it opens Spotify.

## Install the plugin

Open Terminal on your Mac. You can find it by pressing Command-Space, typing
`Terminal`, and pressing Return.

Copy the first command below, paste it into Terminal, and press Return. Then do
the same with the second command.

```bash
codex plugin marketplace add Malayvasa/codex-micro-spotify
codex plugin add codex-micro-spotify@codex-micro-spotify
```

The first command tells Codex where to find this plugin. The second command
installs it.

Quit and reopen ChatGPT after both commands finish, then start a new Codex
task. Skills load when a task starts, so an older task may not recognize
`$spotifylights`.

You should see both Terminal commands finish without an error. In a new Codex
task, typing `$spotifylights` should make Codex use the Spotify Lights skill.

## Create a Spotify app

Spotify needs to know that you are allowing this plugin to read the track
currently playing on your own account. A Spotify app supplies the Client ID
used during that permission screen.

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard)
   and sign in with the Spotify account you want to use.
2. Choose **Create app**.
3. Enter any app name and description. `Codex Micro Spotify` is a fine name.
4. Add this exact value to **Redirect URI**:

   ```text
   http://127.0.0.1:43819/callback
   ```

5. Select **Web API** when Spotify asks which APIs you plan to use.
6. Accept Spotify's Developer Terms and create the app.
7. Open the app's **Settings** page if Spotify does not show the credentials
   immediately.
8. Copy the **Client ID**.

The redirect address must match character for character. Do not change the
numbers, port, or `/callback` path.

You do not need a Client Secret. Do not paste one into Codex or Terminal.

## Connect Spotify

Open a new Codex task and send this message, replacing
`<your-client-id>` with the Client ID you copied:

```text
$spotifylights Set up Spotify Lights with Client ID <your-client-id>.
```

Codex will ask to run the local hardware command. Approve it. Your browser will
then open Spotify's permission page, where you can allow the app to read the
track currently playing.

The setup uses only the `user-read-currently-playing` Spotify permission. It
cannot change playback, edit playlists, or post anything to your account.

You should see a green snake on the outer ring for two seconds. Codex will
report that Spotify authorization and the hardware check succeeded, then the
ring will turn off until you start the session.

## Start the lights

Start playing a song in Spotify first. It can play on your Mac, phone, speaker,
or another device connected to the same Spotify account.

Then ask Codex:

```text
$spotifylights Start my Spotify lights.
```

You should see Codex report the current track, album, and detected color. The
outer ring will use that color as a moving snake.

These are the other everyday commands:

```text
$spotifylights Show my Spotify Lights status.
$spotifylights Stop my Spotify lights.
```

`status` reports the current song, album, color, and last successful update.
`stop` ends the background session and clears the outer ring. It does not
disconnect your Spotify account.

## What the ring does

- The plugin checks Spotify once per second.
- When the album changes, it downloads the cover, finds its main color, and
  makes that color brighter and more saturated.
- The Codex Micro firmware moves the color around the outer ring as a snake.
- Pausing Spotify keeps the last album color on the ring.
- Stopping Spotify Lights clears the outer ring.

The outer ring belongs to one lighting session at a time. Agent-key task
lights are separate and continue to work.

## Troubleshooting

### Codex does not recognize `$spotifylights`

Quit and reopen ChatGPT, then start a new Codex task. If that does not fix it,
run the two installation commands again and check their output for an error.

### Setup says it cannot find the Codex Micro

1. Unplug and reconnect the board.
2. Confirm ChatGPT shows the Codex Micro as connected.
3. Put the board on Layer 1.
4. Install or update [Work Louder Input](https://worklouder.cc/pages/software).
5. In macOS System Settings, open **Privacy & Security > Input Monitoring**
   and allow ChatGPT.

Run the setup message again after completing those checks.

### Spotify rejects the redirect address

Open your app in the Spotify Developer Dashboard and check its Redirect URI.
It must be:

```text
http://127.0.0.1:43819/callback
```

Save the app settings before trying setup again.

### The browser opens, but authorization fails

Check that you copied the Client ID from the same Spotify app that contains the
redirect address above. If setup says port `43819` is busy, quit the process
using that port and retry. The callback server runs only while setup is open.

### The session starts, but the ring has no album color

Make sure a track is actively playing on the connected Spotify account, then
ask:

```text
$spotifylights Show my Spotify Lights status.
```

The status message includes the last safe error if Spotify or the hardware
could not update.

### The color changes a little late

The plugin checks for a new song once per second. It then downloads the album
cover, processes it on your Mac, and writes the color to the board. A slow
network request or Spotify rate limit can add more time; the last working color
stays on the ring.

## Privacy

The plugin runs on your Mac. There is no project-owned server or analytics
service.

- Spotify setup asks only for permission to read your currently playing track.
- Your Spotify refresh token is stored in macOS Keychain.
- Short-lived access tokens stay in the background process's memory.
- Album covers are downloaded to a private temporary folder, processed
  locally, and deleted immediately.
- Status messages and logs exclude OAuth codes, token values, and PKCE data.

The authorization method is called Authorization Code with PKCE. In practical
terms, it lets this desktop plugin connect without storing a Client Secret.

## Update or remove

To update the marketplace and reinstall the current plugin version, run:

```bash
codex plugin marketplace upgrade codex-micro-spotify
codex plugin add codex-micro-spotify@codex-micro-spotify
```

To disconnect Spotify and remove the saved authorization, ask Codex:

```text
$spotifylights Reset and disconnect my Spotify account.
```

After resetting, uninstall the plugin from the Codex Plugins screen if you no
longer want it.

## Development

The hardware-free test suite uses Node's built-in test runner:

```bash
npm test
npm run validate
```

Automated tests do not contact Spotify, macOS Keychain, or real HID hardware.
A release still needs a manual check on a connected Codex Micro.

## License and attribution

Codex Micro Spotify is available under the MIT License.

The small hardware-communication layer comes from
[pejmanjohn/codex-micro-light](https://github.com/pejmanjohn/codex-micro-light)
v0.1.1, also under the MIT License. The included color quantizer keeps its
original MIT notice in `scripts/vendor/`.

Codex, Codex Micro, ChatGPT, Spotify, Work Louder, and their related marks
belong to their owners. This project is not affiliated with or endorsed by
OpenAI, Spotify, or Work Louder.
