// Indexer proxy (Blockfrost API shape): the browser never sees the key, and only the reads and the submit the app uses pass.
const NETWORK = process.env.BLOCKFROST_NETWORK || "preprod";
const BASE = (process.env.INDEXER_URL || `https://cardano-${NETWORK}.blockfrost.io/api/v0`).replace(/\/+$/, "");
const KEY = process.env.INDEXER_KEY || process.env.BLOCKFROST_PROJECT_ID || "";
const KEY_HEADER = process.env.INDEXER_KEY_HEADER || "project_id";

const READS =
  /^(blocks\/latest|epochs\/latest\/parameters|genesis|addresses\/[^/]+(\/utxos|\/transactions)?|txs\/[0-9a-f]{64}(\/utxos|\/metadata)?|metadata\/txs\/labels\/\d+|governance\/(proposals|dreps)(\/[^?]*)?|accounts\/[^/]+|scripts\/[0-9a-f]{56}(\/cbor)?|assets\/[0-9a-f]+(\/addresses)?)$/;
const WRITES = /^(tx\/submit|utils\/txs\/evaluate(\/utxos)?)$/;

const json = (status: number, error: string) =>
  new Response(JSON.stringify({ status_code: status, error, message: error }), {
    status,
    headers: { "content-type": "application/json" },
  });

async function handle(request: Request): Promise<Response> {
  if (!KEY) return json(500, "INDEXER_KEY (or BLOCKFROST_PROJECT_ID) is not set on the server");
  const url = new URL(request.url);
  const path = (url.searchParams.get("path") ?? "").replace(/^\/+/, "");
  url.searchParams.delete("path");
  const allowed = request.method === "POST" ? WRITES.test(path) : READS.test(path);
  if (!allowed) return json(403, `Path not allowed: ${path}`);

  const body = request.method === "POST" ? await request.arrayBuffer() : undefined;
  const call = () =>
    fetch(`${BASE}/${path}${url.search}`, {
      method: request.method,
      headers: {
        [KEY_HEADER]: KEY,
        "content-type": request.headers.get("content-type") ?? "application/json",
      },
      body,
    });
  let upstream = await call();
  // Free indexer tiers rate-limit bursts; reads are safe to repeat.
  for (let n = 1; n <= 3 && request.method === "GET" && [429, 502, 503].includes(upstream.status); n++) {
    await new Promise((r) => setTimeout(r, 400 * n + Math.random() * 300));
    upstream = await call();
  }
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "content-type": upstream.headers.get("content-type") ?? "application/json",
      "cache-control": "no-store",
    },
  });
}

export const GET = handle;
export const POST = handle;
