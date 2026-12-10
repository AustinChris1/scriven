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

export type VaultRow = ListedVault & { vault: VaultState | null; unreadable?: boolean };

export async function loadVaults(): Promise<VaultRow[]> {
  let listed: ListedVault[] = [];
  try {
    listed = await listDeployments(provider);
  } catch (e) {
    // Blockfrost answers 404 when no transaction carries the label yet.
    const text = typeof e === "string" ? e : `${JSON.stringify(e) ?? ""} ${(e as Error)?.message ?? ""}`;
    if ((e as { status?: number })?.status === 404 || /\b404\b|Not Found/.test(text)) return [];
    throw e;
  }
  return mapLimit(listed, 3, async (l) => {
    try {
      return { ...l, vault: await retry(() => fetchVault(provider, l.deployment)) };
    } catch {
      // A failed read is not a closed vault.
      return { ...l, vault: null, unreadable: true };
    }
  });
}

export async function loadVault(id: string) {
  const deployment = await fetchDeployment(provider, id);
  if (!deployment) throw new Error("No Scriven deployment record in that transaction.");
  const vault = await retry(() => fetchVault(provider, deployment));
  return { deployment, vault };
}

async function retry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  for (let n = 1; ; n++) {
    try {
      return await fn();
    } catch (e) {
      if (n >= tries) throw e;
      await new Promise((r) => setTimeout(r, 700 * n));
    }
  }
}

/** Map with at most `limit` requests in flight, to stay under free-tier indexer rate limits. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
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
export async function activeProposals(limit = 16): Promise<Proposal[]> {
  const rows = (await provider.get(`governance/proposals?order=desc&count=${limit}`)) as ProposalRow[];
  const details = await mapLimit(rows, 3, (r) =>
    (provider.get(`governance/proposals/${r.tx_hash}/${r.cert_index}`) as Promise<ProposalDetail>).catch(() => null),
  );
  const live = details.filter(
    (d): d is ProposalDetail =>
      !!d && !d.ratified_epoch && !d.enacted_epoch && !d.dropped_epoch && !d.expired_epoch,
  );
  return mapLimit(live, 3, async (d) => {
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
    });
}

export async function drepRegistered(drepId: string): Promise<boolean> {
  try {
    const d = (await retry(() => provider.get(`governance/dreps/${drepId}`))) as { retired?: boolean; expired?: boolean };
    return !d.retired;
  } catch (e) {
    const text = `${(e as Error)?.message ?? ""} ${JSON.stringify(e) ?? ""}`;
    if ((e as { status?: number })?.status === 404 || /\b404\b|Not Found/.test(text)) return false;
    throw e;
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
