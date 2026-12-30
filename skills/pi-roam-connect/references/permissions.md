# Identity, consent and revocation

Approval creates a reusable non-owner Person. It is not an agent identity, a sandbox, approval of a script or a time-limited lease.

## What is granted

The requesting session needs Work on This device. The Pi owner reviews 1–8 distinct things living in that session, not inherited things or entire workspaces. Only Viewer and Participant are supported. Native role semantics apply; a new Person can also access what Pi makes available to people in general.

| Thing | Viewer | Participant |
|---|---|---|
| Document | Read | Read and write |
| Agent | Read transcripts | Read transcripts, send, stop and archive subagents across the session |

There is no send-only, single-conversation grant. A target in code is not a permission boundary. The plugin does not grant Editor, Admin or Owner. The owner-only server operation rereads the stored request before creating the Person. A generic answer alone cannot grant access.

## Where the credential lives

A local profile is a name, not a bearer token. The server stores a plaintext device login in `~/.pi-roam-connect/` (0700 directory, 0600 file). All processes acting as that OS user, including agents with arbitrary code execution, can use it. Use a trusted single-user host. The local client connects to the stored IPv4 loopback port; verify Pi owns that port, especially after a restart or port change. Do not use a profile with an untrusted loopback listener. Remote profile delivery is not supported.

## Revoke or recover

Remove the Person in **All people** to remove roles and sign-ins. To keep the Person but end current access, end its sign-ins. Remove stale profile files separately. Stopping the program, deleting a file, uninstalling this plugin and revoking access are different actions.

`resolved` means a decision was recorded, not that provisioning succeeded. `ready` checks the corresponding sign-in row and local file metadata, not current permissions, file contents or connectivity. Ordinary provisioning failures trigger best-effort cleanup. Request settlement, account creation and file publication are not atomic across crashes. If provisioning fails, review **All people** for partial grants before requesting a replacement.
