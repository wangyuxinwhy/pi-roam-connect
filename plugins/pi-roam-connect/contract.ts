import {
	admin,
	arr,
	method,
	obj,
	oneOf,
	PersonId,
	type RequestId,
	Server,
	type Static,
	str,
	ThingId,
} from "@earendil-works/pi-roam/v1";
import { piRoamConnectPlugin as p } from "./plugin.ts";
export { p };
export const Name = str({ min: 1, max: 64 });
export const Permissions = arr(obj({ thing: ThingId, role: oneOf("viewer", "participant") }), { min: 1, max: 8 });
export const Input = obj({ name: Name, permissions: Permissions });
export type Input = Static<typeof Input>;
export function validate(input: Input) {
	if (!/^[\p{L}\p{N}][\p{L}\p{N} ._()-]*$/u.test(input.name) || input.name !== input.name.trim())
		throw Error("Use a short, plain identity name");
	if (
		input.permissions.some((x) => !x.thing || x.thing.length > 36 || x.thing.includes(",")) ||
		input.permissions.length < 1 ||
		input.permissions.length > 8 ||
		new Set(input.permissions.map((x) => x.thing)).size !== input.permissions.length
	)
		throw Error("Choose 1–8 distinct things");
}
export const AccessRequest = p.request("access", {
	version: 1,
	input: Input,
	answer: obj({}),
	title: "Pi Roam Connect",
	raisedBy: "agents",
	workerRaise: true,
	answeredBy: { atLeast: admin },
	describe: (i) => `New Person · ${i.name}`,
	waiting: "Waiting for the Pi owner",
	toAgent: (outcome) =>
		outcome.kind === "resolved"
			? "Request resolved. Check pi_roam_connect__status; only ready means a profile is available."
			: undefined,
});
export const Key = obj({ request: str<RequestId>({ min: 1, max: 128 }) });
export const Status = obj({
	status: oneOf("open", "declined", "expired", "closed", "unavailable", "provisioning", "ready"),
	profile: str(),
});
export const Access = p.remote("provision", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	methods: {
		recipient: method(obj({}), PersonId),
		approve: method(Key, str()),
		status: method(Key, Status),
	},
});
