# Pi Roam Connect

Build standalone TypeScript programs that watch Pi Roam objects, call their methods and message agents. Start with **`edic.roam.connect:bootstrap`**.

Ask your agent to watch a document. It can prepare a normal Node project and ask you for a separate Person with access to specific things. Review the targets and roles in the conversation or Inbox. Decline creates nothing. Approve creates a reusable local login, not permission to run one particular script.

**Trust the OS account, not just the proposed code.** Any process running as that account can reuse the login. The Agent thing's Participant role includes reading transcripts, sending messages, stopping runs and archiving subagents across this session. To revoke, remove the Person in **All people**. Stopping a program or removing the plugin does not revoke access.

## For agents

```ts
return (await tools.pi__docs__tools__read({doc: "edic.roam.connect:bootstrap"})).text;
```

Check `pi_roam_connect__profiles` for existing identities and their roles first. Use `pi_roam_connect__request` to create a new Person or `pi_roam_connect__extend` to ask for one additional role. Check `pi_roam_connect__status` after the decision. The program itself uses `pi-roam-connect` and native Pi Roam contracts. The plugin does not run, restart or deploy code.
