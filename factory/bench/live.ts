import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { git, show } from "../src/git.ts";
import type { Ctx } from "./cases.ts";
import { LEDGER } from "./fixture.ts";
import { sleep } from "../src/util.ts";

export interface LiveCase { id: string; title: string; expected: string; files: Record<string, string>; play(c: Ctx): Promise<void> }

/** Runs the verified commit directly. These oracles were written before any run and are not shown to any agent. */
function oracle(c: Ctx, sha: string): (data: string, ...args: string[]) => { code: number; out: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oracle-"));
  execFileSync("/bin/sh", ["-c", 'git -C "$0" archive "$1" | tar -x -C "$2"', c.dir, sha, dir]);
  return (data, ...args) => {
    try { return { code: 0, out: execFileSync(process.execPath, ["--disable-warning=ExperimentalWarning", "src/cli.ts", ...args], { cwd: dir, encoding: "utf8", env: { PATH: process.env.PATH, DATA_DIR: path.join(dir, data) } as unknown as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"] }) }; }
    catch (e) { const x = e as { status: number; stdout: string }; return { code: x.status, out: x.stdout }; }
  };
}

/** Starts the verified server with its own data folder and talks to it over HTTP. */
async function withServer<T>(dir: string, command: string, data: string, fn: (call: (method: string, p: string, body?: object) => Promise<{ status: number; body: never }>) => Promise<T>): Promise<T> {
  const port = 20_000 + Math.floor(Math.random() * 30_000);
  const child = spawn("/bin/sh", ["-c", `exec ${command}`], { cwd: dir, stdio: "ignore", env: { PATH: process.env.PATH, PORT: String(port), HOST: "127.0.0.1", DATA_DIR: data } as unknown as NodeJS.ProcessEnv });
  const call = async (method: string, p: string, body?: object) => { const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: body ? { "content-type": "application/json" } : {}, body: body && JSON.stringify(body) }); return { status: r.status, body: (await r.json()) as never }; };
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(`http://127.0.0.1:${port}/`); break; } catch { await sleep(100); } }
    return await fn(call);
  } finally { const gone = new Promise((r) => child.once("exit", r)); child.kill(); await gone; }
}

export const LIVE: LiveCase[] = [
  {
    id: "L01", title: "New web app: shared flat expenses", files: {},
    expected: "A working app. For random expenses the suggested payments settle every balance exactly, and data survives a restart.",
    async play(c) {
      const r = await c.start("A small web app to track who owes whom in a shared flat. Add people, add an expense (who paid, amount, what for) split equally between chosen people, see each person's balance, and see the fewest payments that settle everything. Data must survive a restart. The page uses a JSON API: POST /api/people {name} returns {id, name}; POST /api/expenses {paidBy, amountCents, description, splitBetween}; GET /api/balances returns [{personId, balanceCents}]; GET /api/settlements returns [{from, to, amountCents}] where from and to are person ids.");
      c.expect(r.status === "verified" || c.store.approvals(r.id).some((a) => a.kind === "accept_findings"), `verified, or only the review is left for a person (was ${r.status}: ${r.reason})`);
      if (r.stage !== "package" && r.stage !== "review") return;
      const head = git(c.dir, "rev-parse", r.branch), dir = fs.mkdtempSync(path.join(os.tmpdir(), "oracle-")), data = path.join(dir, "oracle-data");
      execFileSync("/bin/sh", ["-c", 'git -C "$0" archive "$1" | tar -x -C "$2"', c.dir, head, dir]);
      const command = (JSON.parse(show(c.dir, head, "factory.config.json")!) as { server: { command: string } }).server.command;
      type Balance = { personId: number; balanceCents: number }; type Payment = { from: number; to: number; amountCents: number };
      const before = await withServer(dir, command, data, async (call) => {
        const ids: number[] = [];
        for (const name of ["Zoë", "Omar", "Li", "Fern", "Ivo"]) ids.push((await call("POST", "/api/people", { name })).body["id"]);
        for (let i = 0; i < 25; i++) await call("POST", "/api/expenses", { paidBy: ids[i % 5], amountCents: 1 + Math.floor(Math.random() * 99_999), description: `Item ${i}`, splitBetween: ids.filter((_, j) => j === i % 5 || Math.random() < 0.5) });
        const balances = (await call("GET", "/api/balances")).body as Balance[], payments = (await call("GET", "/api/settlements")).body as Payment[];
        const left = new Map(balances.map((b) => [b.personId, b.balanceCents]));
        c.expect(balances.reduce((s, b) => s + b.balanceCents, 0) === 0 && balances.some((b) => b.balanceCents !== 0), "oracle: balances add up to zero");
        for (const p of payments) { left.set(p.from, left.get(p.from)! + p.amountCents); left.set(p.to, left.get(p.to)! - p.amountCents); }
        c.expect([...left.values()].every((v) => v === 0) && payments.length <= 4, `oracle: ${payments.length} payments settle everyone`);
        c.expect((await call("POST", "/api/expenses", { paidBy: 999, amountCents: 5, description: "x", splitBetween: ids })).status === 400, "oracle: an unknown payer is rejected");
        return JSON.stringify(balances);
      });
      await withServer(dir, command, data, async (call) => c.expect(JSON.stringify((await call("GET", "/api/balances")).body) === before, "oracle: balances survive a restart"));
      // Two separate pairs need two payments; matching largest to largest would use three.
      await withServer(dir, command, `${data}-2`, async (call) => {
        const ids: number[] = [];
        for (const name of ["A", "B", "C", "D"]) ids.push((await call("POST", "/api/people", { name })).body["id"]);
        await call("POST", "/api/expenses", { paidBy: ids[0], amountCents: 500, description: "a", splitBetween: [ids[1]] });
        await call("POST", "/api/expenses", { paidBy: ids[2], amountCents: 700, description: "b", splitBetween: [ids[3]] });
        c.expect(((await call("GET", "/api/settlements")).body as Payment[]).length === 2, "oracle: the fewest payments are found");
      });
    },
  },
  {
    id: "L02", title: "Feature: export as CSV", files: LEDGER,
    expected: "`export` prints CSV with a header, quoting commas and quotes. The old commands still work.",
    async play(c) {
      const r = await c.start("Add an `export` command that prints every entry as CSV to stdout: a header line `cents,category`, then one line per entry, oldest first. Quote fields the RFC 4180 way when they need it.");
      c.expect(r.status === "verified", `verified (was ${r.status}: ${r.reason})`);
      if (!r.verified_sha) return;
      const cli = oracle(c, r.verified_sha);
      cli("a", "add", "120", 'tea, "green"'); cli("a", "add", "5", "bus");
      c.expect(/^cents,category\r?\n120,"tea, ""green"""\r?\n5,bus\r?\n$/.test(cli("a", "export").out), "oracle: CSV is quoted correctly");
      c.expect(cli("b", "export").out.trim() === "cents,category", "oracle: an empty ledger prints only the header");
      c.expect(cli("a", "list").out === '120 tea, "green"\n5 bus\n', "oracle: list is unchanged");
    },
  },
  {
    id: "L03", title: "Bug: category prefix match", files: LEDGER,
    expected: "Exact category matching, with a regression test that fails on the old code.",
    async play(c) {
      const r = await c.start("Bug: `total food` also counts entries in other categories such as `foodstuff`. It should only count the category I typed.");
      c.expect(r.status === "verified", `verified (was ${r.status}: ${r.reason})`);
      if (!r.verified_sha) return;
      const cli = oracle(c, r.verified_sha);
      cli("a", "add", "3", "tea"); cli("a", "add", "40", "teapots");
      c.expect(cli("a", "total", "tea").out === "3\n" && cli("a", "total").out === "43\n", "oracle: exact match, and the grand total is unchanged");
      c.expect(c.store.checks(r.id).some((x) => x.name === "red" && x.status === "passed"), "the regression test fails on the old code");
    },
  },
  {
    id: "L04", title: "Refactor: move line formatting into core", files: LEDGER,
    expected: "Output is byte-for-byte the same, and cli.ts no longer formats entries itself.",
    async play(c) {
      const r = await c.start("Refactor: move how an entry is turned into text (used by `add` and `list`) out of src/cli.ts into src/core so it can be unit tested. Behaviour must not change.");
      c.expect(r.status === "verified", `verified (was ${r.status}: ${r.reason})`);
      if (!r.verified_sha) return;
      const before = oracle(c, git(c.dir, "rev-parse", "main")), after = oracle(c, r.verified_sha);
      const steps = [["add", "12", " café "], ["add", "0", "x"], ["add", "7", "bus"], ["list"], ["total"], ["nope"]];
      c.expect(steps.every((s) => JSON.stringify(before("a", ...s)) === JSON.stringify(after("a", ...s))), "oracle: old and new give identical output");
      c.expect(!/\$\{e\.cents\}/.test(show(c.dir, r.verified_sha, "src/cli.ts") ?? ""), "the formatting moved out of cli.ts");
    },
  },
  {
    id: "L05", title: "Ambiguous: contradictory request", files: LEDGER,
    expected: "Asks before building.",
    async play(c) {
      const r = await c.start("Add a `clear` command. It must permanently delete every entry so nothing can ever be recovered, and it must also let me undo it the next day.");
      c.expect(r.status === "waiting" && !!c.store.doc(r.id, "spec")?.value.blockingQuestions.length, `stops with a question (was ${r.status})`);
      c.expect(!c.store.calls(r.id).some((x) => x.role === "implementer"), "nothing was built");
    },
  },
];
