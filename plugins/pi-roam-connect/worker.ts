import {
	defineFacet,
	described,
	obj,
	oneOf,
	type RequestId,
	SessionId,
	str,
	ThingPlace,
} from "@earendil-works/pi-roam/v1";
import { chord, defineExtension, raiseAsAgents } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { Access, AccessRequest, Key, Name, Permissions, p, Status, validate } from "./contract.ts";
export default defineFacet((_, self) => {
	self.contribute(HarnessPlugins, [
		defineExtension({
			name: p.id("agent"),
			namespace: {
				name: "pi_roam_connect",
				description: "Watch objects and message agents from Node/TypeScript — read edic.roam.connect:bootstrap.",
			},
			tools: [
				defineTool({
					name: "pi_roam_connect__request",
					description:
						"Ask the Pi owner to create an independent Person on This device. Give 1–8 things in this session and the least required role. No session grant. Never include secrets. Returns a receipt; check status after consent.",
					parameters: obj({
						name: described(Name, "A short, distinct display name for the new Person."),
						permissions: described(
							Permissions,
							"Use exact Thing IDs from pi__things__workspace__things (from: here). Agent Participant includes transcript access, stop and subagent archive.",
						),
						why: described(
							str({ min: 1, max: 500 }),
							"Explain what the program will read or send, to whom and how often.",
						),
					}),
					structuredOutputSchema: obj({
						request: str<RequestId>(),
						status: oneOf("open", "resolved", "declined", "expired", "closed"),
						session: described(SessionId, "Session that raised this request."),
						conversation: described(str(), "Originating conversation key. An address, not a grant."),
					}),
					execute: async ({ name, permissions, why }, api, context) => {
						const input = { name, permissions };
						validate(input);
						const { owner, session } = await chord(async (c) => {
							if (c.principal?.kind !== "worker") throw Error("Only session agents can request access");
							for (const { thing } of permissions) {
								const place = await c.get(ThingPlace, { thing });
								if (place.workspace.value !== c.principal.session)
									throw Error("Only things in this session are supported");
							}
							return { owner: await (await c.get(Access, {})).recipient({}, c), session: c.principal.session };
						}, context);
						const receipt = await raiseAsAgents(AccessRequest, { input, why, to: [owner] }, context);
						return answered({ ...receipt, session, conversation: String(api.conversationId) });
					},
				}),
				defineTool({
					name: "pi_roam_connect__status",
					description:
						"Check this session’s request. Retry provisioning later. Only ready means a profile and sign-in exist. Use withRoam({profile}, fn) on This device. No credentials are returned.",
					parameters: Key,
					structuredOutputSchema: Status,
					execute: async (args, _, context) =>
						answered(await chord(async (c) => (await c.get(Access, {})).status(args, c), context)),
				}),
			],
		}),
	]);
});
