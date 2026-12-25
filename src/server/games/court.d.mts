import type { Server } from "node:http";
import type {courtRank} from "./court-rank.ts";
export function attachCourt(server: Server, options?: {rank: ReturnType<typeof courtRank>}): void;
