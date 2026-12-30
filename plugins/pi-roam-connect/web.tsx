import { Button, Stack, Text } from "@earendil-works/elanor-react";
import { BACKGROUND_CONTEXT as base, defineFacet } from "@earendil-works/pi-roam/v1";
import { KeyIcon, type RequestFormProps, requestForm, useHost, useTargetNames } from "@earendil-works/pi-roam/v1/web";
import { useMemo, useState } from "react";
import { Access, AccessRequest, type Input } from "./contract.ts";

function Approval(form: RequestFormProps<Input, Record<string, never>>) {
	const host = useHost();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(false);
	const things = useMemo(() => form.input.permissions.map((p) => p.thing), [form.input]);
	const names = useTargetNames({ things, at: form.workspace });
	if (!form.canAnswer) return null;
	const missing = things.some((id) => names.things.get(id)?.workspace !== form.workspace);
	const grantsAgent = form.input.permissions.find(
		({ thing }) => names.things.get(thing)?.kind === "pi.sessions.agent",
	);
	const disabled = busy || form.pending || form.refreshing;
	const approve = async () => {
		setBusy(true);
		setError(false);
		try {
			await host.root(async (c) => (await c.get(Access, {})).approve({ request: form.request }, c), base);
		} catch {
			setError(true);
		} finally {
			setBusy(false);
		}
	};
	return (
		<Stack align="stretch" gap="small">
			{form.input.permissions.map(({ thing, role }) => (
				<div
					key={thing}
					style={{
						display: "flex",
						justifyContent: "space-between",
						gap: 12,
						overflowWrap: "anywhere",
					}}
				>
					<span title={`${names.things.get(thing)?.kind.split(".").at(-1)} · ${thing}`}>
						<bdi>{names.things.get(thing)?.name || thing}</bdi>
						<small
							style={{
								display: "block",
								opacity: 0.74,
								textTransform: "capitalize",
							}}
						>
							{names.things.get(thing)?.kind.split(".").at(-1)} · {thing.slice(-8)}
						</small>
					</span>
					<span>{role === "viewer" ? "Viewer" : "Participant"}</span>
				</div>
			))}
			{grantsAgent && (
				<Text>
					{grantsAgent.role === "participant"
						? "Agent access covers all conversations here: read transcripts, send messages, stop runs and archive subagents."
						: "Agent access includes reading transcripts across this session."}
				</Text>
			)}
			<Text>Any process running under this OS account can reuse the login.</Text>
			{missing && !names.loading && <Text>One or more things are unavailable here.</Text>}
			{error && <Text>Approval failed. Check the request and All people.</Text>}
			<Stack direction="row" align="center" gap="small">
				<Button
					data-pi-roam-connect-decline=""
					hierarchy="tertiary"
					disabled={disabled}
					onClick={() => void form.decline()}
				>
					Decline
				</Button>
				<Button
					data-pi-roam-connect-approve=""
					pending={busy}
					disabled={disabled || missing}
					onClick={() => void approve()}
				>
					Approve
				</Button>
			</Stack>
		</Stack>
	);
}
export default defineFacet((_, self) =>
	requestForm(self, AccessRequest, Approval, {
		icon: KeyIcon,
		keepDraft: true,
	}),
);
