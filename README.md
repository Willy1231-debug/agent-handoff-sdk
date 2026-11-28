# Agent Handoff SDK

A local bridge for Claude Code, Codex, and OpenCode. Each agent can save a checkpoint with the goal, decisions, files, verified work, and next steps. The next agent opens it through a tool call and can continue the task.

## Switch agents

Use Node.js 22 or later and sign in to both agent clients. From your coding project's directory, install the SDK and start the outgoing agent:

```sh
npm install agent-handoff-sdk@0.2.0
npx agent-handoff start claude
```

Work in Claude Code as usual. When you're ready to switch, ask **“Save a handoff for the next agent.”** Wait for it to report that the checkpoint was saved. Back in the same directory, run:

```sh
npx agent-handoff resume codex
```

Codex opens, loads the checkpoint itself, and continues. To go back, ask Codex to save a handoff and run `resume claude`. You can also use `start codex` to begin a task in Codex. Approve the MCP tool if the client asks.

The launcher uses the clients on your PATH and can find the Claude Desktop binary on macOS if `claude` isn't on PATH. Use `--binary <path>` for another installation. Use the same `--project <id>` on both launches to keep parallel tasks separate, or `--dir <path>` on both launches for a different checkpoint location. The defaults are project `workspace` and the current directory's `.agent-handoff`. Both agents should be able to access the same source files.

The bridge is free to run. It has no dependencies, separate API key, or hosted service. Claude Code and Codex use their own accounts and applicable usage limits. Checkpoints are saved when you ask and contain the notes the agent chooses to record. If you use the bridge in another repository, add `.agent-handoff/` to that repository's ignore list to keep local notes out of commits.

## Use OpenCode

Install the SDK in the workspace, then add this entry to the project’s `opencode.json` or merge it into the existing `mcp.servers` configuration. Match the project ID and store directory you use with the other client.

```json
{
  "mcp": {
    "servers": {
      "agent_handoff": {
        "type": "local",
        "command": ["node", "./node_modules/agent-handoff-sdk/src/mcp.js", "--dir", ".agent-handoff", "--project", "workspace", "--agent", "OpenCode"],
        "codemode": false
      }
    }
  }
}
```

Start OpenCode in that directory. Ask it to **“save a handoff for the next agent”** before switching or **“load the handoff and continue”** when returning. OpenCode offers free hosted models. Check its [model list](https://opencode.ai/docs/console/models/#free-models) for current availability.

## Try the local store without signing in

From a source checkout, `npm pack` builds a local package archive. A project can install that archive with `npm install /path/to/agent-handoff-sdk-0.2.0.tgz`. The installed package exposes the `agent-handoff` command and the `agent-handoff-sdk` JavaScript import. Run `npm exec -- agent-handoff --help` from the project where it is installed.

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

Each publication creates an immutable JSON file. `latest(project)` returns the newest valid checkpoint, ordered by timestamp and then checkpoint ID. It falls back to an older valid snapshot when necessary and reports an error if all saved snapshots are unreadable. `history(project)` lists checkpoints oldest first and reports unreadable files. Agents can also inspect the JSON files directly in `.agent-handoff/<project>/checkpoints/`.

The checkpoint format is versioned (`schemaVersion: 1`). Each save records a full snapshot. If agents publish competing snapshots, inspect `history()` for both. Existing 0.1.0 snapshots carry over when you install 0.2.0. Upgrade both clients together because the preview launcher uses a separate pointer to find the latest save.

Report bugs in [GitHub Issues](https://github.com/Willy1231-debug/SDK-for-agent-handoff-context/issues). The SDK is [MIT licensed](LICENSE).
