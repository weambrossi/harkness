import fs from "node:fs";
import path from "node:path";
import type { AgentRequest } from "../src/agents.ts";
import { factoryHome } from "../src/util.ts";
import { CASES } from "./cases.ts";

/** Loaded through FACTORY_SCRIPTED_AGENTS. Call counts live on disk so they survive kill -9. */
export default async function handle(req: AgentRequest<unknown>): Promise<unknown> {
  const c = CASES.find((x) => x.id === process.env.FACTORY_BENCH_CASE);
  const fn = c?.script[req.role];
  if (!fn) throw new Error(`Case ${process.env.FACTORY_BENCH_CASE} has no script for ${req.role}.`);
  const counter = path.join(factoryHome(), `count-${req.role}`);
  fs.appendFileSync(counter, "x");
  return fn(req, fs.statSync(counter).size);
}
