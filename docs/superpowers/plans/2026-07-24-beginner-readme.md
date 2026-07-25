# Beginner README Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the insider-facing README with a first-time setup guide that a Codex Micro owner can follow without prior project knowledge.

**Architecture:** Keep the public guide in the root `README.md` and enforce its onboarding contract in the existing Node security test. The guide moves from visible outcome to prerequisites, installation, Spotify configuration, connection, daily use, troubleshooting, and then reference material.

**Tech Stack:** Markdown, Node.js built-in test runner, repository validator, GitHub

## Global Constraints

- The project remains macOS only.
- Every user creates and connects their own Spotify Developer app.
- The exact redirect URI is `http://127.0.0.1:43819/callback`.
- Setup needs a Spotify Client ID and never a Client Secret.
- Remove the top-level `codex-micro-light` comparison from the reader-facing introduction.
- Preserve the upstream attribution in the license section.
- Do not change runtime behavior.

---

### Task 1: Lock the beginner onboarding contract

**Files:**
- Modify: `test/security.test.cjs`
- Test: `test/security.test.cjs`

**Interfaces:**
- Consumes: the complete contents of `README.md`
- Produces: a regression test that checks beginner sections, exact commands, success guidance, and removed insider copy

- [ ] **Step 1: Extend the README test**

Add assertions requiring these reader-facing headings and checks:

```js
  for (const heading of [
    '## What you need',
    '## Install the plugin',
    '## Create a Spotify app',
    '## Connect Spotify',
    '## Start the lights',
    '## Troubleshooting',
  ]) {
    assert.match(readme, new RegExp(`^${heading}$`, 'm'));
  }
  assert.match(readme, /You should see/);
  assert.match(readme, /You do not need a Client Secret/);
  assert.doesNotMatch(
    readme,
    /does not require `codex-micro-light` or another lighting plugin/i,
  );
```

- [ ] **Step 2: Run the focused test and verify the new contract fails**

Run:

```bash
node --test test/security.test.cjs
```

Expected: the README test fails because the current headings and success
guidance do not match the new beginner contract.

- [ ] **Step 3: Commit the failing documentation contract**

```bash
git add test/security.test.cjs
git commit -m "test: require beginner readme onboarding"
```

### Task 2: Rewrite the public README

**Files:**
- Modify: `README.md`
- Test: `test/security.test.cjs`

**Interfaces:**
- Consumes: the onboarding contract from Task 1 and the existing CLI commands
- Produces: a complete first-time guide with copy-and-paste setup instructions

- [ ] **Step 1: Replace the introduction and section order**

Open with the visible effect:

```markdown
# Codex Micro Spotify

Codex Micro Spotify makes the outer light ring on your Work Louder Codex
Micro match the album you are playing on Spotify. It picks one strong color
from the album cover, brightens it, and sends it around the ring as a moving
snake.
```

Follow it with a short setup overview, then use this section order:

```markdown
## What you need
## Install the plugin
## Create a Spotify app
## Connect Spotify
## Start the lights
## What the ring does
## Troubleshooting
## Privacy
## Update or remove
## Development
## License and attribution
```

- [ ] **Step 2: Make each setup section self-checking**

Include the exact marketplace commands:

```bash
codex plugin marketplace add Malayvasa/codex-micro-spotify
codex plugin add codex-micro-spotify@codex-micro-spotify
```

Explain how to restart ChatGPT, start a new Codex task, create a Spotify app,
select Web API, add the exact redirect URI, copy the Client ID, approve access,
and start the lights. After installation, connection, and startup, add one
plain sentence beginning with `You should see` that describes the successful
result.

- [ ] **Step 3: Keep reference material below the walkthrough**

Retain the privacy model, update commands, development commands, MIT license,
and upstream attribution. Explain PKCE only in the privacy section. Keep
hardware compatibility warnings concise and below the initial explanation.

- [ ] **Step 4: Run the focused test and verify it passes**

Run:

```bash
node --test test/security.test.cjs
```

Expected: all security tests pass.

- [ ] **Step 5: Commit the README rewrite**

```bash
git add README.md
git commit -m "docs: rewrite readme for first-time setup"
```

### Task 3: Validate and publish the documentation

**Files:**
- Verify: `README.md`
- Verify: `test/security.test.cjs`
- Verify: `scripts/validate.cjs`

**Interfaces:**
- Consumes: the committed README and test contract
- Produces: a green release tree and a verified public GitHub README

- [ ] **Step 1: Run the full release gate**

Run:

```bash
npm test
npm run validate
git status --short
```

Expected: 56 tests plus the expanded README assertions pass, the validator
prints `codex-micro-spotify is valid`, and Git reports no uncommitted files.

- [ ] **Step 2: Push the main branch**

```bash
git push origin main
```

Expected: GitHub accepts the new documentation commits.

- [ ] **Step 3: Read the published GitHub page**

Open `https://github.com/Malayvasa/codex-micro-spotify` and verify that the
beginner introduction, setup headings, exact redirect URI, and exact plugin
installation commands render on the public repository page.
