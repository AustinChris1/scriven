import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const network = env.BLOCKFROST_NETWORK || "preprod";
  return {
    plugins: [react(), tailwindcss(), nodePolyfills({ globals: { Buffer: true, process: true, global: true } })],
    resolve: {
      alias: { "@scriven": here("../off-chain/src/scriven.ts") },
      // The off-chain sources live outside this package; resolve their imports from here.
      dedupe: ["@meshsdk/core", "@contracts-library/meshjs"],
    },
    server: {
      // Same contract as api/bf.ts in production: the project key stays server side.
      proxy: {
        "/api/bf": {
          target: `https://cardano-${network}.blockfrost.io`,
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api\/bf/, "/api/v0"),
          headers: { project_id: env.BLOCKFROST_PROJECT_ID ?? "" },
        },
      },
    },
    build: { target: "es2022", chunkSizeWarningLimit: 8000 },
  };
});
