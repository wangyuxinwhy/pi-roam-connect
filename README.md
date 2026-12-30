# Pi Roam Connect

Write a TypeScript program that watches a live Pi Roam document and wakes an agent when the text changes. Run it with Node, under its own identity, without building a plugin for each program.

**[Install the plugin](#install-in-pi-roam)** · [Use the client](#use-the-typescript-client) · [Examples](examples) · [Permissions](plugins/roma-connect/docs/permissions.md)

## Install in Pi Roam

For **Pi Roam 1.12.0** and **Node.js 26.15.1+**. Local profiles are for a trusted, single-user machine. The plugin runs server code with access to your Pi. Review the source before installing.

In **Plugins → Add plugin**, paste `git:github.com/wangyuxinwhy/pi-roam-connect@v0.1.0`, or run:

```sh
pi-roam plugin install git:github.com/wangyuxinwhy/pi-roam-connect@v0.1.0
```

Look for **Roma Connect** (`roma.connect`). In a session with Work on This device, try:

> Create a document and watch it from a standalone TypeScript program. After I pause typing for three seconds, send one diff to this conversation and stop. Ask me before granting access.

The agent can find the [bootstrap guide](plugins/roma-connect/docs/bootstrap.md) through the `roma_connect` tool namespace. You review the actual things and roles in the conversation or Inbox. No separate skill install is needed inside Pi.

![Native approval card for a document watcher, showing both requested roles and the associated access](media/approval.png)

**Approval is for a reusable identity, not a script.** Any process running as the same OS user can reuse the local login. Document Viewer is enough to watch. Agent Participant also allows reading transcripts, stopping runs and archiving subagents across the session. For a read-only demo ask for terminal output instead. Remove the Person under **All people** to revoke it. [Trust model and limitations →](plugins/roma-connect/docs/permissions.md)

## Use the TypeScript client

In an ESM project, install the SDK and the prebuilt client from the [GitHub release](https://github.com/wangyuxinwhy/pi-roam-connect/releases/tag/v0.1.0). The repository root is a plugin source, not the client package.

```sh
npm install --ignore-scripts --save-exact @earendil-works/pi-roam@1.12.0 https://github.com/wangyuxinwhy/pi-roam-connect/releases/download/v0.1.0/pi-roam-connect-0.1.0.tgz
```

```ts
// whoami.ts
import { Me } from "@earendil-works/pi-roam/v1";
import { withRoam } from "pi-roam-connect";

await withRoam(async ctx => {
  const me = (await ctx.get(Me, {})).me.value;
  console.log(me.kind);
});
```

Run `ROMA_CONNECT_PROFILE=rc-… node whoami.ts` with an approved local profile. If you already have an authorized sign-in, the [client](packages/connect) also works without the plugin.

`withRoam` gives you a native Chord context. `connect()` returns a native host you close yourself. There is no script runner, application-specific API or automatic replay of writes.

| Start with | What it does |
|---|---|
| [Read a document](examples/read-document.ts) | Resolve an address, check `read`, fetch Markdown |
| [Watch changes](examples/document-watch.ts) | Debounce edits and ignore presence-only events |
| [Notify an agent once](examples/document-watch-directed.ts) | Address an explicit conversation and submit a `followUp` |

## Other coding agents

Copy [skills/pi-roam-connect](skills/pi-roam-connect) including `references/` into your agent's supported skills directory. The skill teaches the workflow; it cannot issue credentials. Outside Pi, arrange an approved profile on the same device or use an authorized explicit connection. Nothing installs global skills or modifies your prompt automatically.

## Develop

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run test:page   # full suite including Chrome, desktop and phone viewports
npm run pack:client
```

Tests use disposable Pi servers and a faux model. The approval test starts an independent Node process with a newly granted profile. Edit guides under `plugins/roma-connect/docs/` and code under `examples/`, then run `npm run docs` to refresh the examples topic and portable skill. Generated files are checked for drift.

MIT · Independent project, not an official Pi Roam distribution.
