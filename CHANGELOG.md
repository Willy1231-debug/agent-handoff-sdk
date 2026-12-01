# Changelog

## 0.2.1

- Reject missing entries in checkpoint arrays before saving, so a successful save can be read back.
- Read long project histories within the process's open-file limit and identify unreadable snapshots by filename.
- Report missing or ambiguous CLI store paths before opening or creating a store.

## 0.2.0

- Package the SDK and CLI for npm under the MIT license. The minimum Node.js version is 22.
- Read the newest valid checkpoint directly from disk, including checkpoints saved with the 0.1.0 preview. Resume can recover from an unreadable latest snapshot when an older valid one exists.
- Keep concurrent saves in history and resolve timestamp ties by checkpoint ID. Upgrade both sides of an existing handoff together so they use the same lookup behavior.
