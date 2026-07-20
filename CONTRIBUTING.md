# Contributing to SameFrame

Thanks for helping improve SameFrame.

## Before you start

- Search existing issues before opening a new one.
- Keep changes focused on synchronized, local-first playback.
- Do not add video uploads, host-to-peer file transfer, analytics, chat, or persistent room data without prior discussion.
- Preserve the privacy model: video bytes must remain on each participant's device.

## Development

```bash
npm ci
npm run dev
```

Before submitting a pull request:

```bash
npm run check
```

For UI changes, verify the entry flow, direct room-link flow, host and guest states, and a mobile viewport. Add or update tests for room-state or validation changes.

## Pull requests

- Explain what changed and why.
- Keep unrelated refactors separate.
- Include reproduction and verification steps for fixes.
- Include screenshots for visible UI changes.
- Confirm that no video content, credentials, personal data, or generated build output is committed.

By contributing, you agree that your contributions will be licensed under the MIT License.
