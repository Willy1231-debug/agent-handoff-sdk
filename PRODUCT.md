# Agent Handoff design

## Problem

When work moves between coding agents, the next session needs the goal, decisions, unfinished work, and relevant files. A checkpoint carries that context in a format each tool can read.

## Intended experience

1. An agent finishes a work segment and publishes a checkpoint.
2. The checkpoint records what it knows, what it changed, what remains, and where to verify it.
3. A second agent loads that checkpoint and continues with the same goal.
4. The second agent can publish a new checkpoint; the history stays inspectable.

## Design boundaries

- **Explicit context.** A checkpoint is a snapshot of the work state. It records the agent name, timestamp, checkpoint ID, and relevant artifacts. The receiving agent verifies consequential claims against the files and tests before acting.
- **One format across clients.** The JavaScript API, CLI, and MCP server validate and use the same versioned schema. The SDK can also format a checkpoint as plain text for tools that accept pasted context.
- **Separate saves.** Each checkpoint is written to its own file. Concurrent updates remain available in history so the next agent can review both.
- **Local storage.** Checkpoints are files in the project directory by default. Use a trusted directory and keep checkpoint files out of version control when they contain project details.
