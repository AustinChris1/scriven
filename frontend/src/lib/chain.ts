import { BlockfrostProvider, type NetworkInput } from "@meshsdk/core";

import type { ScrivenContext } from "@scriven";

import { NETWORK } from "./format";

export * from "./format";

export const provider = new BlockfrostProvider(`${window.location.origin}/api/bf`);

export const ctx: ScrivenContext = { provider, network: NETWORK as NetworkInput };
