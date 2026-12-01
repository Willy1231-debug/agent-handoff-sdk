# Agent Handoff SDK

Switch coding agents without restating the task. Agent Handoff SDK saves the goal, decisions, relevant files, and next steps in a local checkpoint that another session can pick up. Use it with Codex, Claude Code, OpenCode v2, or directly from JavaScript.

## Install

Use Node.js 22 or later. Install the tagged release from GitHub in your project directory:

```sh
npm install git+https://github.com/Willy1231-debug/agent-handoff-sdk.git#v0.2.1
```

To try an unpublished build, run `npm pack` in the SDK checkout and install the resulting archive in your project with `npm install /path/to/agent-handoff-sdk-0.2.1.tgz`.

## Save and resume a handoff

Install and sign in to the agent clients you plan to use. To switch from OpenCode to Codex, [configure OpenCode](#use-opencode-v2) and start it from your project directory. When you're ready to switch, ask **“Save a handoff for the next agent.”** Wait for confirmation, then run this from the same directory:

```sh
npx agent-handoff resume codex
```

To go back, ask Codex to save a handoff, then ask OpenCode to **“load the handoff and continue.”** This round trip was verified with live OpenCode and Codex sessions.

To begin a new session with the handoff tools in Codex or Claude Code, use `start`:

```sh
npx agent-handoff start codex
npx agent-handoff start claude
```

Choose the command for the client you want. `resume` works with both names and asks the client to load the latest checkpoint through MCP. Approve the tool if prompted. Claude Code's MCP connection has been verified. Its full signed-in round trip is pending.

Both agents need access to the project files. The default project ID is `workspace` and the default store is `./.agent-handoff`. If you set `--project <id>` or `--dir <path>`, use the same values in both clients. On case-insensitive filesystems, use project IDs that differ by more than letter case.

The launcher finds clients on your `PATH` and can also find Claude Code bundled with Claude Desktop on macOS. Use `--binary <path>` to point to a specific executable.

## Use OpenCode v2

Install the SDK in the project, then add this entry to `opencode.json` or merge it into your existing `mcp.servers` configuration. Match the project ID and store directory you use with the other client.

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

Start OpenCode from the project directory where you saved `opencode.json`.

## JavaScript API

```js
import { HandoffStore, formatHandoff } from 'agent-handoff-sdk';

const store = new HandoffStore('./.agent-handoff');

await store.publish({
  project: 'my-app',
  agent: 'Claude Code',
  goal: 'Ship the settings page',
  summary: 'The form is built. Saving still needs validation.',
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

## Checkpoint storage

Each save writes a versioned JSON snapshot under `.agent-handoff/<project>/checkpoints/`. `latest(project)` reads the newest valid snapshot by timestamp and then checkpoint ID. It falls back to an older valid snapshot if necessary and reports an error if every snapshot is unreadable. `history(project)` lists snapshots oldest first and reports unreadable files. Competing saves are kept as separate snapshots.

The SDK runs locally without a separate API key or hosted service. Your agent clients use their own accounts and usage limits. Checkpoints can include private project details. Keep the store in a trusted directory and add `.agent-handoff/` to your project's `.gitignore`.

Version `0.2.1` reads schema v1 checkpoints from `0.2.0` and the `0.1.0` preview. Upgrade both sides of an existing handoff together so they look up the latest checkpoint the same way.

## Development

Run these from the SDK checkout. The first two commands exercise the local store without an agent session.

```sh
node src/cli.js publish examples/checkpoint.json
node src/cli.js latest example-app --json
npm test
npm run check
```

See the [design notes](https://github.com/Willy1231-debug/agent-handoff-sdk/blob/main/PRODUCT.md) and [changelog](CHANGELOG.md). Report bugs in [GitHub Issues](https://github.com/Willy1231-debug/agent-handoff-sdk/issues). Released under the [MIT license](LICENSE).
