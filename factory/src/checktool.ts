import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

export interface CheckServer { url: string; token: string; calls: number; close(): Promise<void> }

/** Deletes one regular file inside the workspace. Links are not followed and git data is off limits. */
export function deleteFile(root: string, file: string): string {
  const full = path.resolve(root, file), parent = path.dirname(full);
  if (!fs.existsSync(parent) || !fs.lstatSync(full, { throwIfNoEntry: false })?.isFile()) throw new Error(`${file} is not a file.`);
  const rel = path.relative(fs.realpathSync(root), path.join(fs.realpathSync(parent), path.basename(full)));
  if (rel.startsWith("..") || path.isAbsolute(rel) || rel.split(path.sep)[0] === ".git") throw new Error(`${file} is outside the workspace.`);
  fs.rmSync(full);
  return `Deleted ${rel}`;
}

/**
 * The implementer has no shell. This MCP server is its only way to execute
 * anything, and it can only name a check the product's locked config defines.
 */
export async function startCheckServer(root: string, names: string[], run: (name: string) => Promise<string>): Promise<CheckServer> {
  const token = randomBytes(24).toString("hex");
  let queue: Promise<unknown> = Promise.resolve();
  const remove = {
    name: "delete_file",
    description: "Delete one file in this workspace, for example after moving its contents elsewhere.",
    inputSchema: { type: "object", properties: { path: { type: "string" } }, required: ["path"], additionalProperties: false },
  };
  const tool = {
    name: "run_check",
    description: "Run one of the project's checks in this workspace and return its result. This is the only way to execute code.",
    inputSchema: { type: "object", properties: { name: { type: "string", enum: names } }, required: ["name"], additionalProperties: false },
  };
  const result: CheckServer = { url: "", token, calls: 0, close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()); }) };
  const server = http.createServer(async (req, res) => {
    if (req.headers.authorization !== `Bearer ${token}`) return void res.writeHead(401).end();
    if (req.method !== "POST") return void res.writeHead(405).end();
    let body = "";
    for await (const chunk of req) body += String(chunk);
    let msg: { id?: number | string; method: string; params?: { protocolVersion?: string; name?: string; arguments?: { name?: string; path?: string } } };
    try { msg = JSON.parse(body); } catch { return void res.writeHead(400).end(); }
    if (msg.id === undefined) return void res.writeHead(202).end();
    const reply = (payload: object) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, ...payload }));
    if (msg.method === "initialize") return void reply({ result: { protocolVersion: msg.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "factory", version: "1" } } });
    if (msg.method === "ping") return void reply({ result: {} });
    if (msg.method === "tools/list") return void reply({ result: { tools: [tool, remove] } });
    if (msg.method === "tools/call") {
      const name = msg.params?.arguments?.name ?? "";
      if (msg.params?.name === "delete_file") {
        result.calls++;
        try { return void reply({ result: { content: [{ type: "text", text: deleteFile(root, msg.params.arguments?.path ?? "") }] } }); }
        catch (e) { return void reply({ result: { isError: true, content: [{ type: "text", text: (e as Error).message }] } }); }
      }
      if (msg.params?.name !== "run_check" || !names.includes(name)) return void reply({ result: { isError: true, content: [{ type: "text", text: `Unknown check. Choose one of: ${names.join(", ")}` }] } });
      result.calls++;
      const job = queue.then(() => run(name)); // one at a time per workspace
      queue = job.catch(() => undefined);
      try { return void reply({ result: { content: [{ type: "text", text: await job }] } }); }
      catch (e) { return void reply({ result: { isError: true, content: [{ type: "text", text: String(e) }] } }); }
    }
    reply({ error: { code: -32601, message: "Method not found" } });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  result.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  return result;
}
