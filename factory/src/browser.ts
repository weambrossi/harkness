import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { sleep } from "./util.ts";

const CHROME = [process.env.FACTORY_CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"];
export const findChrome = (): string | null => CHROME.find((c): c is string => !!c && fs.existsSync(c)) ?? null;

/** Page-side helpers: find controls the way a person (or screen reader) would. */
const LIB = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const name = (e) => {
    const by = e.getAttribute('aria-labelledby');
    if (by) return norm(by.split(/\\s+/).map((i) => document.getElementById(i)?.textContent).join(' '));
    if (e.getAttribute('aria-label')) return norm(e.getAttribute('aria-label'));
    if (e.labels?.length) return norm([...e.labels].map((l) => { const c = l.cloneNode(true); c.querySelectorAll('input,select,textarea').forEach((x) => x.remove()); return c.textContent; }).join(' '));
    if (e.matches('input[type=submit],input[type=button]')) return norm(e.value);
    return norm(e.textContent) || norm([...e.querySelectorAll('img')].map((i) => i.alt).join(' ')) || norm(e.title) || norm(e.placeholder);
  };
  const find = (want, sel) => {
    const all = [...document.querySelectorAll(sel)].filter((e) => vis(e) || e.matches('input[type=checkbox],input[type=radio],input[type=file]'));
    const w = norm(want).toLowerCase(), n = (e) => name(e).toLowerCase();
    return all.find((e) => n(e) === w) || all.find((e) => n(e).startsWith(w)) || all.find((e) => n(e).includes(w));
  };
  const FIELD = 'input:not([type=hidden]),textarea,select,[contenteditable=true]', CLICK = 'button,a[href],[role=button],[role=link],[role=tab],[role=checkbox],[role=menuitem],[role=option],summary,input[type=submit],input[type=button],input[type=checkbox],input[type=radio],label';
  const ROLE = { heading: 'h1,h2,h3,h4,h5,h6', button: 'button,input[type=submit],input[type=button]', link: 'a[href]', checkbox: 'input[type=checkbox]', radio: 'input[type=radio]', textbox: 'input:not([type]),input[type=text],input[type=email],input[type=search],textarea', combobox: 'select', list: 'ul,ol', listitem: 'li', table: 'table', group: 'fieldset', main: 'main', navigation: 'nav', form: 'form', status: 'output', img: 'img' };
  const role = (r, want) => [...document.querySelectorAll('[role="' + r + '"]' + (ROLE[r] ? ',' + ROLE[r] : ''))].filter(vis).some((e) => {
    const n = norm(r === 'group' && e.querySelector('legend') ? e.querySelector('legend').textContent : name(e)).toLowerCase();
    return !want || n.includes(norm(want).toLowerCase());
  });
  return { vis, norm, name, find, role, FIELD, CLICK };
})()`;

export class Browser {
  private ws!: WebSocket;
  private id = 0;
  private pending = new Map<number, { resolve: (v: Record<string, unknown>) => void; reject: (e: Error) => void }>();
  private session = "";
  readonly errors: string[] = [];
  private proc: ChildProcess;
  private base: string;
  private constructor(proc: ChildProcess, base: string) { this.proc = proc; this.base = base; }

  static async open(base: string, profile: string): Promise<Browser> {
    const bin = findChrome();
    if (!bin) throw new Error("Chrome is not installed, so browser scenarios cannot run.");
    fs.mkdirSync(profile, { recursive: true });
    const proc = spawn(bin, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--use-mock-keychain", "--disable-background-networking", "--window-size=1280,900",
      "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost", "about:blank"], { stdio: ["ignore", "ignore", "pipe"], detached: true });
    const b = new Browser(proc, base);
    const url = await new Promise<string>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("Chrome did not start within 20 seconds.")), 20_000);
      let buf = "";
      proc.stderr!.on("data", (d) => { buf += String(d); const m = /ws:\/\/\S+/.exec(buf); if (m) { clearTimeout(t); resolve(m[0]); } });
      proc.on("exit", () => { clearTimeout(t); reject(new Error("Chrome exited at startup.")); });
    }).catch((e) => { b.kill(); throw e; });
    b.ws = new WebSocket(url);
    await new Promise<void>((r, j) => { b.ws.onopen = () => r(); b.ws.onerror = () => j(new Error("Could not connect to Chrome.")); });
    b.ws.onmessage = (m) => b.receive(JSON.parse(String(m.data)));
    const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
    b.session = (await b.send("Target.attachToTarget", { targetId, flatten: true })).sessionId as string;
    await b.send("Page.enable"); await b.send("Runtime.enable");
    return b;
  }
  private receive(m: { id?: number; result?: Record<string, unknown>; error?: { message: string }; method?: string; params?: Record<string, unknown> }): void {
    if (m.id !== undefined) {
      const p = this.pending.get(m.id); this.pending.delete(m.id);
      if (m.error) p?.reject(new Error(m.error.message)); else p?.resolve(m.result ?? {});
    } else if (m.method === "Runtime.exceptionThrown") {
      const d = (m.params?.exceptionDetails ?? {}) as { text?: string; exception?: { description?: string } };
      this.errors.push(d.exception?.description ?? d.text ?? "Uncaught error");
    } else if (m.method === "Page.javascriptDialogOpening") void this.send("Page.handleJavaScriptDialog", { accept: true });
  }
  private send(method: string, params: object = {}): Promise<Record<string, unknown>> {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error(`Chrome did not answer ${method}.`)); }, 20_000);
      this.pending.set(id, { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
      this.ws.send(JSON.stringify({ id, method, params, ...(this.session ? { sessionId: this.session } : {}) }));
    });
  }
  private async eval<T>(body: string): Promise<T> {
    const r = await this.send("Runtime.evaluate", { expression: `(() => { const L = ${LIB}; ${body} })()`, returnByValue: true, userGesture: true });
    const ex = r.exceptionDetails as { exception?: { description?: string } } | undefined;
    if (ex) throw new Error(ex.exception?.description ?? "Page script failed.");
    return (r.result as { value: T }).value;
  }
  private async until(probe: () => Promise<boolean>, message: () => Promise<string>, ms = 6000): Promise<void> {
    const end = Date.now() + ms;
    for (;;) {
      if (await probe().catch(() => false)) return;
      if (Date.now() > end) throw new Error(await message());
      await sleep(100);
    }
  }
  text(): Promise<string> { return this.eval("return L.norm(document.body?.innerText)"); }

  async act(action: string, target: string | null, value: string | null): Promise<void> {
    const T = JSON.stringify(target ?? ""), V = JSON.stringify(value ?? "");
    const controls = () => this.eval<string>(`return [...document.querySelectorAll(L.FIELD + ',' + L.CLICK)].filter(L.vis).map(L.name).filter(Boolean).slice(0, 25).join(' | ')`);
    const missing = async () => `No control named ${T}. Visible controls: ${await controls()}`;
    if (action === "goto" || action === "reload") {
      if (action === "goto") await this.send("Page.navigate", { url: new URL(target ?? "/", this.base).href });
      else await this.send("Page.reload");
      await sleep(150);
      await this.until(() => this.eval("return document.readyState === 'complete' && location.href !== 'about:blank'"), async () => "The page did not finish loading.", 20_000);
    } else if (action === "fill" || action === "select") {
      await this.until(() => this.eval(`return !!L.find(${T}, L.FIELD)`), missing);
      await this.eval(`const e = L.find(${T}, L.FIELD); e.focus(); let v = ${V};
        if (e.tagName === 'SELECT') { const o = [...e.options].find((o) => L.norm(o.text) === v || o.value === v); if (!o) throw new Error('No option ' + v); v = o.value; }
        const p = e.tagName === 'SELECT' ? HTMLSelectElement : e.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
        Object.getOwnPropertyDescriptor(p.prototype, 'value').set.call(e, v);
        e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));`);
    } else if (action === "click") {
      await this.until(() => this.eval(`const e = L.find(${T}, L.CLICK); return !!e && !e.disabled`), missing);
      await this.eval(`const e = L.find(${T}, L.CLICK); e.scrollIntoView({ block: 'center' }); e.focus?.(); e.click();`);
      await sleep(100);
    } else if (action === "press") {
      const key = value ?? "Enter";
      const codes: Record<string, number> = { Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, ArrowUp: 38, " ": 32 };
      const common = { key, code: key === " " ? "Space" : key, windowsVirtualKeyCode: codes[key] ?? key.toUpperCase().charCodeAt(0) };
      await this.send("Input.dispatchKeyEvent", { type: "keyDown", ...common, ...(key === "Enter" ? { text: "\r" } : key.length === 1 ? { text: key } : {}) });
      await this.send("Input.dispatchKeyEvent", { type: "keyUp", ...common });
      await sleep(100);
    } else if (action === "expectText") {
      await this.until(async () => (await this.text()).toLowerCase().includes((value ?? "").replace(/\s+/g, " ").trim().toLowerCase()), async () => `Expected the page to show ${V}. It shows: ${(await this.text()).slice(0, 600)}`);
    } else if (action === "expectNoText") {
      await this.until(async () => !(await this.text()).toLowerCase().includes((value ?? "").toLowerCase()), async () => `Expected the page not to show ${V}.`, 3000);
    } else if (action === "expectRole") {
      await this.until(() => this.eval(`return L.role(${V}, ${T})`), async () => `Expected a ${value} named ${T}.`);
    } else if (action === "expectNoRole") {
      await this.until(async () => !(await this.eval(`return L.role(${V}, ${T})`)), async () => `Expected no ${value} named ${T}.`, 3000);
    } else if (action === "expectValue") {
      await this.until(() => this.eval(`const e = L.find(${T}, L.FIELD); return !!e && (e.type === 'checkbox' || e.type === 'radio' ? String(e.checked) : e.value) === ${V}`), async () => `Expected ${T} to hold ${V}.`);
    } else if (action === "a11y") {
      const issues = await this.eval<string[]>(`const out = [];
        if (!document.documentElement.lang) out.push('<html> has no lang');
        if (!L.norm(document.title)) out.push('the page has no title');
        if (!document.querySelector('main,[role=main]')) out.push('there is no main landmark');
        if (!document.querySelector('h1')) out.push('there is no h1');
        for (const e of document.querySelectorAll('input:not([type=hidden]),select,textarea')) if (L.vis(e) && !(e.labels?.length || e.getAttribute('aria-label') || e.getAttribute('aria-labelledby'))) out.push('unlabelled field: ' + e.outerHTML.slice(0, 100));
        for (const e of document.querySelectorAll('button,a[href]')) if (L.vis(e) && !L.name(e)) out.push('unnamed control: ' + e.outerHTML.slice(0, 100));
        for (const e of document.querySelectorAll('img:not([alt])')) out.push('image without alt: ' + e.src);
        return out;`);
      if (issues.length) throw new Error(`Accessibility problems: ${issues.join("; ")}`);
    }
  }
  async screenshot(file: string): Promise<void> {
    const r = await this.send("Page.captureScreenshot", { format: "png" });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(r.data as string, "base64"));
  }
  private kill(): void { try { process.kill(-this.proc.pid!, "SIGKILL"); } catch { /* already gone */ } }
  async close(): Promise<void> {
    try { this.ws.close(); } catch { /* socket already closed */ }
    const gone = new Promise<void>((r) => (this.proc.exitCode !== null || this.proc.signalCode ? r() : this.proc.once("exit", () => r())));
    this.kill();
    await gone;
  }
}
