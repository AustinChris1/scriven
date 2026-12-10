import { Link } from "react-router-dom";

import { ada, NETWORK } from "../lib/format";
import { useAsync } from "../lib/hooks";
import { loadVaults, PHASE_LABEL, phaseOf } from "../lib/vaults";

export default function LiveBook() {
  const { data, loading, error } = useAsync(loadVaults, []);
  const now = Date.now();
  const locked = (data ?? []).reduce((a, v) => a + (v.vault?.lovelace ?? 0), 0);
  return (
    <section className="border-t border-line bg-bg2">
      <div className="mx-auto max-w-6xl px-5 py-24">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h2 className="max-w-[22ch] text-balance font-display text-[clamp(1.9rem,3.6vw,2.75rem)] font-semibold leading-[1.08] tracking-[-0.03em]">
            Every vault is listed from the chain itself.
          </h2>
          <p className="font-display text-muted">
            {loading ? (
              "Reading the chain"
            ) : error ? (
              "Chain data unavailable right now"
            ) : (
              <>
                <span className="tnum text-fg">{data?.length ?? 0}</span> on {NETWORK},{" "}
                <span className="tnum text-fg">{ada(locked)}</span> ADA held
              </>
            )}
          </p>
        </div>
        <div className="mt-10 grid gap-3 md:grid-cols-3">
          {(data ?? []).slice(0, 3).map((v) => (
            <Link
              key={v.id}
              to={`/vault/${v.id}`}
              className="press group rounded-[12px] border border-line-strong bg-cheque p-4 transition-colors duration-150 hover:border-accent"
            >
              <p className="font-mono text-xs text-muted">No. {v.id.slice(0, 10)}</p>
              <p className="mt-3 font-display text-2xl font-semibold tnum">{ada(v.vault?.lovelace ?? 0)} ADA</p>
              <p className="mt-1 text-sm text-muted">
                {ada(v.deployment.terms.perVote)} ADA per vote, {PHASE_LABEL[phaseOf(v.deployment, v.vault, now)].toLowerCase()}
              </p>
            </Link>
          ))}
          {!loading && !error && (data?.length ?? 0) === 0 && (
            <div className="rounded-[12px] border border-dashed border-line-strong p-6 text-muted md:col-span-3">
              No vault has been launched on {NETWORK} yet.{" "}
              <Link to="/launch" className="text-fg underline">
                Launch the first one
              </Link>
              .
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

