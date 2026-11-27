# Product brief

## Problem

People use several AI agents on the same work. Each tool has its own conversation and memory, so the next agent may lose the goal, decisions, unfinished work, or the location of important files. Re-explaining the project costs time and creates mistakes.

## Intended experience

1. An agent finishes a work segment and publishes a checkpoint.
2. The checkpoint records what it knows, what it changed, what remains, and where to verify it.
3. A second agent loads that checkpoint and continues with the same goal.
4. The second agent can publish a new checkpoint; the history stays inspectable.

The SDK should make this flow easy to add to existing agent tools. The long-term experience might feel like agents sharing one project memory, but the data must remain explicit and attributable to its source.

## First version: acceptance criteria

- One stable checkpoint schema that does not assume a particular model provider.
- Local persistence that works across separate processes and tools.
- A JavaScript API and CLI to publish and read checkpoints.
- Human-readable handoff text for agents that only accept pasted prompts.
- Provenance through agent name, timestamp, checkpoint ID, and artifact references.
- Validation of required fields and project IDs.

## Design boundaries

- A checkpoint is a full snapshot of the work state, not a complete transcript or hidden model memory.
- The SDK stores claims; the receiving agent verifies claims against files, tests, or other sources before high-impact action.
- Competing agent updates are kept in history. Automatic conflict resolution would risk silently discarding decisions.
- Local files are the initial transport. Provider adapters, hosted sync, access control, redaction, and automatic summarization are later decisions.

## First integration

Claude Code and Codex now connect to the same local checkpoint store through MCP. The user asks the first agent to save, then the launcher opens the second agent and asks it to load the checkpoint.

The first coding exercise used a URL query builder. The receiving agent had to read the checkpoint to learn the unfinished behavior, implement it in the shared file, and run tests. The live Codex session completed that exercise from a checkpoint written by the local test harness. Claude Code connected to the server, and its model run requires a Claude sign-in on the test machine.

## Live round trip with OpenCode

OpenCode wrote an integer duration parser and used MCP to save the decimal rules for the next stage. A fresh Codex session loaded those rules through MCP, implemented them, ran the Node tests, and saved a checkpoint for review. A fresh OpenCode session loaded the Codex checkpoint, reran all three tests, and independently checked negative inputs and the safe integer boundary.

This verifies the shared checkpoint format and tool calls between two live clients. Claude Code’s MCP connection was verified separately. A live Claude Code model still needs to read and save a checkpoint to verify that client’s full workflow.
