import {
  fetchDeployment,
  fetchVault,
  type GovActionId,
  listDeployments,
  type ListedVault,
  type ScrivenDeployment,
  type VaultState,
} from "@scriven";

import { provider } from "./chain";

export type Phase = "funding" | "paying" | "ended" | "closed";

export function phaseOf(d: ScrivenDeployment, vault: VaultState | null, now: number): Phase {
  if (!vault) return "closed";
  if (now < d.terms.termStart) return "funding";
  if (now < d.terms.termEnd) return "paying";
  return "ended";
}

export const PHASE_LABEL: Record<Phase, string> = {
  funding: "Open for funding",
  paying: "Paying votes",
  ended: "Term ended, ready to close",
  closed: "Closed and refunded",
};

export type VaultRow = ListedVault & { vault: VaultState | null };

export async function loadVaults(): Promise<VaultRow[]> {
  let listed: ListedVault[] = [];
  try {
    listed = await listDeployments(provider);
  } catch (e) {
    // Blockfrost answers 404 when no transaction carries the label yet.
    if ((e as { status?: number }).status === 404 || /404/.test(String((e as Error).message))) return [];
    throw e;
  }
  return Promise.all(
    listed.map(async (l) => ({ ...l, vault: await fetchVault(provider, l.deployment).catch(() => null) })),
  );
}

export async function loadVault(id: string) {
  const deployment = await fetchDeployment(provider, id);
  if (!deployment) throw new Error("No Scriven deployment record in that transaction.");
  const vault = await fetchVault(provider, deployment);
  return { deployment, vault };
}

export type Proposal = GovActionId & { type: string; title: string | null; expiresEpoch: number | null };

type ProposalRow = { tx_hash: string; cert_index: number; governance_type: string };
type ProposalDetail = ProposalRow & {
  ratified_epoch: number | null;
  enacted_epoch: number | null;
  dropped_epoch: number | null;
  expired_epoch: number | null;
  expiration: number | null;
};

/** Live governance actions a DRep can vote on now, newest first. */
export async function activeProposals(limit = 24): Promise<Proposal[]> {
  const rows = (await provider.get(`governance/proposals?order=desc&count=${limit}`)) as ProposalRow[];
  const details = await Promise.all(
    rows.map((r) =>
      (provider.get(`governance/proposals/${r.tx_hash}/${r.cert_index}`) as Promise<ProposalDetail>).catch(() => null),
    ),
  );
  const live = details.filter(
    (d): d is ProposalDetail =>
      !!d && !d.ratified_epoch && !d.enacted_epoch && !d.dropped_epoch && !d.expired_epoch,
  );
  return Promise.all(
    live.map(async (d) => {
      let title: string | null = null;
      try {
        const m = (await provider.get(`governance/proposals/${d.tx_hash}/${d.cert_index}/metadata`)) as {
          json_metadata?: { body?: { title?: unknown } };
        };
        const t = m.json_metadata?.body?.title;
        title = typeof t === "string" ? t : null;
      } catch {
        title = null;
      }
      return {
        txHash: d.tx_hash,
        index: d.cert_index,
        type: d.governance_type,
        title,
        expiresEpoch: d.expiration,
      };
    }),
  );
}

export async function drepRegistered(drepId: string): Promise<boolean> {
  try {
    const d = (await provider.get(`governance/dreps/${drepId}`)) as { retired?: boolean; expired?: boolean };
    return !d.retired;
  } catch {
    return false;
  }
}

export const GOV_TYPE_LABEL: Record<string, string> = {
  info_action: "Info",
  treasury_withdrawals: "Treasury withdrawal",
  parameter_change: "Parameter change",
  hard_fork_initiation: "Hard fork",
  no_confidence: "No confidence",
  new_committee: "Committee",
  new_constitution: "Constitution",
};
