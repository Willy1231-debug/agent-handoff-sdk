# Agent Handoff SDK

A local bridge for Claude Code, Codex, and OpenCode. Each agent can save a checkpoint with the goal, decisions, files, verified work, and next steps. The next agent opens it through a tool call and can continue the task.

## Switch agents

Use Node.js 20+ and sign in to both agent clients. From your coding project's directory, run `start` using the path to this project's launcher:

```sh
node "/path/to/Agent Handoff/src/cli.js" start claude
```

Work in Claude Code as usual. When you're ready to switch, ask **“Save a handoff for the next agent.”** Wait for it to report that the checkpoint was saved. Back in the same directory, run:

```sh
node "/path/to/Agent Handoff/src/cli.js" resume codex
```

Codex opens, loads the checkpoint itself, and continues. To go back, ask Codex to save a handoff and run `resume claude`. You can also use `start codex` to begin a task in Codex. Approve the MCP tool if the client asks.

The launcher uses the clients on your PATH and can find the Claude Desktop binary on macOS if `claude` isn't on PATH. Use `--binary <path>` for another installation. Use the same `--project <id>` on both launches to keep parallel tasks separate, or `--dir <path>` on both launches for a different checkpoint location. The defaults are project `workspace` and the current directory's `.agent-handoff`. Both agents should be able to access the same source files.

The bridge is free to run. It has no dependencies, separate API key, or hosted service. Claude Code and Codex use their own accounts and applicable usage limits. Checkpoints are saved when you ask and contain the notes the agent chooses to record. If you use the bridge in another repository, add `.agent-handoff/` to that repository's ignore list to keep local notes out of commits.

## Use OpenCode

In OpenCode v2, add this entry to the project’s `opencode.json` or merge it into the existing `mcp.servers` configuration. Replace the first two command entries with your absolute paths to Node and the Agent Handoff MCP script. Match the project ID and store directory you use with Codex.

```json
{
  "mcp": {
    "servers": {
      "agent_handoff": {
        "type": "local",
        "command": ["/path/to/node", "/path/to/Agent Handoff/src/mcp.js", "--dir", ".agent-handoff", "--project", "workspace", "--agent", "OpenCode"],
        "codemode": false
      }
    }
  }
}
```

Start OpenCode in that directory. Ask it to **“save a handoff for the next agent”** before switching or **“load the handoff and continue”** when returning. OpenCode offers free hosted models. Check its [model list](https://opencode.ai/docs/console/models/#free-models) for current availability.

## Try the local store without signing in

From a source checkout, `pnpm pack` builds a local package archive. A project can install that archive with `npm install /path/to/agent-handoff-sdk-0.1.0.tgz`. The installed package exposes the `agent-handoff` command and the `agent-handoff-sdk` JavaScript import. Run `npm exec -- agent-handoff --help` from the project where it is installed.

```sh
node src/cli.js publish examples/checkpoint.json
node src/cli.js latest example-app
node src/cli.js latest example-app --json
node --test
```

The default store is `./.agent-handoff`. Set another location with `--dir <path>` or the SDK constructor. Keep the store within a trusted project workspace; checkpoint content may include private context.

## SDK

```js
import { HandoffStore, formatHandoff } from 'agent-handoff-sdk';

const store = new HandoffStore('./.agent-handoff');

await store.publish({
  project: 'my-app',
  agent: 'Claude Code',
  goal: 'Ship the settings page',
  summary: 'The form is built; saving still needs validation.',
  decisions: ['Reuse the existing settings endpoint'],
  nextSteps: ['Add save validation', 'Run the settings test'],
  openQuestions: ['Should empty display names be allowed?'],
  artifacts: [{ uri: 'src/settings.ts', note: 'Current form implementation' }],
});

const checkpoint = await store.latest('my-app');
if (checkpoint) {
  console.log(formatHandoff(checkpoint)); // Give this to the next agent.
}
```

Each publication creates an immutable JSON file. `latest(project)` returns the most recently published checkpoint, and `history(project)` returns all checkpoints. Agents can also read the JSON files directly, so the format does not depend on this SDK.

The checkpoint format is versioned (`schemaVersion: 1`). Each save records a full snapshot. If agents publish competing snapshots, inspect `history()` for both.
