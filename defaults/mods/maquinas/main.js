// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Máquinas: CPU, memória e disco deste PC e das máquinas do `hc machine add`,
// mais o uso das contas (agy). Abre como diálogo: mod.open {name: "maquinas"}
// (paleta ou "Máquinas…" no menu +). Atualiza sozinho enquanto está aberto.
//
// Barato de propósito: uma chamada curta do Node por máquina a cada poucos segundos
// (sem PowerShell por segundo). Sem Node, cai para uma consulta CIM (Windows) ou
// /proc (Linux) com intervalo maior. Os números ficam em shared("maquinas.numeros")
// para outros mods (o Escritório, mais tarde) lerem sem medir de novo.

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, exec, hc, props, setShared, theme, window } from "herdr";

const LOCAL_MS = 4000;      // este PC
const REMOTE_MS = 10000;    // outras máquinas (passa pela rede)
const SLOW_MS = 15000;      // sem Node: consulta mais pesada, menos vezes
const MACHINES_MS = 60000;  // relê a lista do `hc machine ls`
const AGY_MS = 120000;      // `agy usage` muda devagar
const SHARE_MS = 10000;     // quanto em quanto grava em shared() (vai para o disco)

// A sonda, em Node. Devolve contadores acumulados da CPU; a % sai da diferença
// entre duas leituras, então ela roda rápido e sem esperar.
const PROBE = `
const os = require('os'), fs = require('fs');
let idle = 0, total = 0;
const cpus = os.cpus();
for (const c of cpus) { const t = c.times; idle += t.idle; total += t.user + t.nice + t.sys + t.idle + t.irq; }
const disks = [];
const disk = (name, p) => { try { const s = fs.statfsSync(p); const size = s.blocks * s.bsize; if (size > 0) disks.push({ name, free: s.bavail * s.bsize, size }); } catch {} };
if (process.platform === 'win32') {
  for (const l of 'CDEFGHIJKLMNOPQRSTUVWXYZ') if (fs.existsSync(l + ':\\\\')) disk(l + ':', l + ':\\\\');
} else {
  disk('/', '/');
  const h = os.homedir();
  try { if (fs.statSync(h).dev !== fs.statSync('/').dev) disk(h, h); } catch {}
}
console.log(JSON.stringify({ os: process.platform, host: os.hostname(), cpus: cpus.length, idle, total, mem: os.totalmem(), free: os.freemem(), disks }));
`;

// Sem Node no Windows: uma consulta CIM só (a CPU já vem em %).
const PS_PROBE = "$o=Get-CimInstance Win32_OperatingSystem;" +
  "$c=(Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter \"Name='_Total'\").PercentProcessorTime;" +
  "$d=@(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { @{name=$_.DeviceID;free=[double]$_.FreeSpace;size=[double]$_.Size} });" +
  "@{host=$env:COMPUTERNAME;pct=[double]$c;mem=[double]$o.TotalVisibleMemorySize*1024;free=[double]$o.FreePhysicalMemory*1024;disks=$d} | ConvertTo-Json -Compress -Depth 3";

// O Gerenciador de Tarefas do Windows mostra "% Processor Utility" (conta o turbo do
// processador), que fica acima do tempo ocupado que o Node mede. O typeperf lê esse
// mesmo contador: um programa pequeno, sem PowerShell, que espera 1 s e sai.
const TYPEPERF = ["\\Processor Information(_Total)\\% Processor Utility", "-si", "1", "-sc", "1"];
function parseTypeperf(stdout) {
  const m = stdout.match(/^"[^"]*","([\d.,]+)"\s*$/m);
  const n = m ? Number(m[1].replace(",", ".")) : NaN;
  return Number.isFinite(n) ? n : null;
}

// Sem Node no Linux: /proc e df.
const SH_PROBE = "hostname; head -n1 /proc/stat; grep -E '^(MemTotal|MemAvailable):' /proc/meminfo; df -Pk / | tail -n1";

function base64(text) {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < text.length; i += 3) {
    const a = text.charCodeAt(i), b = text.charCodeAt(i + 1), c = text.charCodeAt(i + 2);
    const n = (a << 16) | ((b || 0) << 8) | (c || 0);
    out += abc[(n >> 18) & 63] + abc[(n >> 12) & 63] + (i + 1 < text.length ? abc[(n >> 6) & 63] : "=") + (i + 2 < text.length ? abc[n & 63] : "=");
  }
  return out;
}
// Em base64 para chegar intacta em qualquer máquina (sem brigar com aspas).
const NODE_ARGS = ["-e", `eval(Buffer.from('${base64(PROBE)}','base64').toString())`];

function parseSh(stdout) {
  const lines = stdout.trim().split("\n");
  const cpu = (lines[1] ?? "").trim().split(/\s+/).slice(1).map(Number);
  if (cpu.length < 4 || cpu.some(Number.isNaN)) throw new Error("sem /proc");
  const idle = cpu[3] + (cpu[4] ?? 0);
  const total = cpu.slice(0, 8).reduce((s, n) => s + n, 0);
  const kb = (k) => Number((stdout.match(new RegExp(`${k}:\\s+(\\d+)`)) ?? [])[1] ?? 0) * 1024;
  const df = (lines.at(-1) ?? "").trim().split(/\s+/);
  const disks = df.length >= 6 ? [{ name: df[5], free: Number(df[3]) * 1024, size: Number(df[1]) * 1024 }] : [];
  return { host: lines[0]?.trim(), idle, total, mem: kb("MemTotal"), free: kb("MemAvailable"), disks };
}

// Formatos em português: 12,4 GB, 37%.
const comma = (n, d = 1) => n.toFixed(d).replace(".", ",");
function bytes(n) {
  const gb = n / 1024 ** 3;
  if (gb >= 1000) return `${comma(gb / 1024)} TB`;
  if (gb >= 100) return `${Math.round(gb)} GB`;
  return `${comma(gb)} GB`;
}
const pct = (n) => `${Math.round(n)}%`;

function until(iso) {
  const when = Date.parse(iso);
  if (!Number.isFinite(when) || when < Date.UTC(2000, 0, 1)) return "";
  const min = Math.round((when - Date.now()) / 60000);
  if (min <= 0) return "renova agora";
  if (min < 60) return `renova em ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `renova em ${h} h`;
  return `renova em ${Math.round(h / 24)} dias`;
}

// `agy usage`: linhas "grupo<TAB>limite<TAB>88%<TAB>quando renova".
function parseAgy(stdout) {
  const groups = [];
  for (const line of stdout.split(/\r?\n/)) {
    const [group, label, left, reset] = line.split("\t").map((s) => s?.trim());
    if (!group || !label || !/%$/.test(left ?? "")) continue;
    const name = group.replace(/^Claude and GPT models$/i, "Modelos Claude e GPT").replace(/^Gemini Models$/i, "Modelos Gemini");
    const span = /five\s*hour/i.test(label) ? "5 horas" : /week/i.test(label) ? "Semana" : label;
    let g = groups.find((x) => x.name === name);
    if (!g) groups.push(g = { name, limits: [] });
    g.limits.push({ span, left: Number(left.replace("%", "")), reset: reset ?? "" });
  }
  return groups;
}

export default class Maquinas extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    // Uma entrada por máquina; null é este PC.
    this.list = [{ name: null, state: "ok" }];
    this.data = {};    // nome -> { host, cpu, mem, free, disks, error, at }
    this.prev = {};    // nome -> { idle, total } da leitura anterior
    this.how = {};     // nome -> "node" | "ps" | "sh" (o que funcionou lá)
    this.busy = {};
    this.due = {};
    this.windows = {}; // nome -> é Windows (aí a CPU vem do typeperf)
    this.agy = null;   // null: ainda vendo; { groups } | { error }
    this.sharedAt = 0;
    if (checking()) return;
    cx.spawn(async (cx) => {
      let machinesAt = 0, agyAt = 0;
      for (;;) {
        // Janela escondida ou minimizada: não mede (nada para mostrar).
        if (window()?.visible === false) { await cx.sleep(2000); continue; }
        const now = Date.now();
        if (now - machinesAt >= MACHINES_MS) { machinesAt = now; this.loadMachines(cx); }
        if (now - agyAt >= AGY_MS) { agyAt = now; this.loadAgy(cx); }
        for (const m of this.list) {
          const key = m.name ?? "";
          if (this.busy[key] || now < (this.due[key] ?? 0) || m.state === "unreachable") continue;
          this.measure(m.name, cx);
        }
        await cx.sleep(1000);
      }
    });
  }

  loadMachines(cx) {
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["machine", "ls", "--json"]);
        if (r.code !== 0) return;
        const added = (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary && m.name);
        this.list = [{ name: null, state: "ok" }, ...added.map((m) => ({ name: m.name, state: m.state, why: m.why }))];
        cx.notify();
      } catch {}
    });
  }

  loadAgy(cx) {
    cx.spawn(async (cx) => {
      try {
        const r = await exec("agy", ["usage"], { timeout: 30000 });
        const groups = r.code === 0 ? parseAgy(r.stdout) : [];
        this.agy = groups.length ? { groups } : { error: "O agy não devolveu o uso agora." };
      } catch {
        this.agy = { error: "O agy não está instalado neste PC." };
      }
      cx.notify();
    });
  }

  // Tenta o jeito que funcionou da última vez; sem nenhum, Node, depois CIM/sh.
  async probe(name) {
    const on = name;
    const tries = this.how[name ?? ""] ? [this.how[name ?? ""]] : ["node", "ps", "sh"];
    let last = null;
    for (const how of tries) {
      try {
        let r;
        if (how === "node") {
          // No Windows, a CPU vem do typeperf, junto (é o número do Gerenciador de Tarefas).
          const tp = this.windows[name ?? ""] ? exec("typeperf", TYPEPERF, { on, timeout: 8000 }).catch(() => null) : null;
          r = await exec("node", NODE_ARGS, { on, timeout: 8000 });
          const t = tp && await tp;
          if (r.code === 0) {
            const d = JSON.parse(r.stdout.trim());
            this.windows[name ?? ""] = d.os === "win32";
            const util = t?.code === 0 ? parseTypeperf(t.stdout) : null;
            this.how[name ?? ""] = how;
            return { ...d, how, util };
          }
        }
        else if (how === "ps") r = await exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", PS_PROBE], { on, timeout: 15000 });
        else r = await exec("sh", ["-c", SH_PROBE], { on, timeout: 8000 });
        if (r.code !== 0) throw new Error(r.stderr.trim().slice(0, 200));
        const d = how === "sh" ? parseSh(r.stdout) : JSON.parse(r.stdout.trim());
        this.how[name ?? ""] = how;
        return { ...d, how };
      } catch (e) { last = e; }
    }
    delete this.how[name ?? ""];
    throw last ?? new Error("sem resposta");
  }

  measure(name, cx) {
    const key = name ?? "";
    this.busy[key] = true;
    cx.spawn(async (cx) => {
      let wait = name === null ? LOCAL_MS : REMOTE_MS;
      try {
        const d = await this.probe(name);
        let cpu = typeof d.pct === "number" ? d.pct : null;
        if (cpu === null && typeof d.total === "number") {
          const p = this.prev[key];
          if (p && d.total > p.total) cpu = 100 * (1 - (d.idle - p.idle) / (d.total - p.total));
          this.prev[key] = { idle: d.idle, total: d.total };
          if (cpu === null && typeof d.util !== "number") wait = 1000; // a primeira % sai na próxima leitura
        }
        if (typeof d.util === "number") cpu = d.util;
        if (d.how !== "node") wait = Math.max(wait, SLOW_MS);
        const old = this.data[key];
        this.data[key] = {
          host: d.host, cores: d.cpus,
          cpu: cpu === null ? old?.cpu ?? null : Math.max(0, Math.min(100, cpu)),
          mem: d.mem, used: d.mem - d.free,
          disks: (d.disks ?? []).filter((x) => x.size > 0),
          at: Date.now(),
        };
      } catch (e) {
        this.data[key] = { ...this.data[key], error: name === null ? "Não consegui medir este PC." : "Sem resposta dessa máquina agora." };
        wait = Math.max(wait, SLOW_MS);
      }
      this.busy[key] = false;
      this.due[key] = Date.now() + wait;
      this.share();
      cx.notify();
    });
  }

  share() {
    const now = Date.now();
    if (now - this.sharedAt < SHARE_MS) return;
    this.sharedAt = now;
    const out = {};
    for (const [k, d] of Object.entries(this.data)) {
      if (d.error && !d.at) continue;
      out[k || "este-pc"] = { host: d.host, cpu: d.cpu, ramUsada: d.used, ramTotal: d.mem, discos: (d.disks ?? []).map((x) => ({ nome: x.name, livre: x.free, total: x.size })), em: d.at };
    }
    setShared("maquinas.numeros", out);
  }

  bar(t, fraction) {
    const f = Math.max(0, Math.min(1, fraction));
    const color = f >= 0.9 ? t.ansi1 : f >= 0.75 ? t.ansi3 : t.accent;
    return div().h(6).w_full().rounded(3).bg(t.border).overflow_hidden()
      .child(div().h_full().rounded(3).bg(color).w(`${(f * 100).toFixed(1)}%`));
  }

  meter(t, id, label, value, fraction) {
    return v_flex().id(id).gap(4).flex_none()
      .child(h_flex().items_center()
        .child(div().flex_1().text_color(t.muted).child(label))
        .child(div().text_color(t.foreground).child(value)))
      .child(this.bar(t, fraction));
  }

  card(t, m) {
    const key = m.name ?? "";
    const d = this.data[key];
    const title = m.name === null ? "Este PC" : m.name;
    const sub = d?.host && d.host !== m.name ? d.host : "";
    const head = h_flex().items_center().gap(8)
      .child(div().text_size(13.5).font_semibold().text_color(t.foreground).child(title))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(sub))
      .child(div().text_size(11).text_color(d?.error ? t.ansi1 : t.dim)
        .child(m.state === "unreachable" ? "fora do ar" : d?.error ? "sem resposta" : d?.at ? "" : "medindo…"));
    const box = v_flex().id(`maq-${key || "local"}`).p(12).gap(10).rounded(8).border_1().border_color(t.border).bg(t.background).flex_none().child(head);
    if (m.state === "unreachable") return box.child(div().text_color(t.dim).child(m.why ? `Não deu para falar com ela: ${m.why}` : "Não deu para falar com ela agora."));
    if (!d?.at) return box.when(Boolean(d?.error), (el) => el.child(div().text_color(t.dim).child(d?.error ?? "")));
    const cpuText = d.cpu === null ? "…" : pct(d.cpu) + (d.cores ? ` de ${d.cores} núcleos` : "");
    return box
      .child(this.meter(t, `cpu-${key}`, "CPU", cpuText, (d.cpu ?? 0) / 100))
      .child(this.meter(t, `ram-${key}`, "Memória", `${bytes(d.used)} de ${bytes(d.mem)} (${pct(100 * d.used / d.mem)})`, d.used / d.mem))
      .children(d.disks.map((x, i) => this.meter(t, `disco-${key}-${i}`, `Disco ${x.name}`, `${bytes(x.free)} livres de ${bytes(x.size)}`, 1 - x.free / x.size)));
  }

  usage(t) {
    const box = v_flex().id("uso-contas").p(12).gap(8).rounded(8).border_1().border_color(t.border).bg(t.background).flex_none()
      .child(h_flex().items_center()
        .child(div().flex_1().text_size(13.5).font_semibold().text_color(t.foreground).child("Uso das contas"))
        .child(div().text_size(11).text_color(t.dim).child("agy")));
    if (!this.agy) return box.child(div().text_color(t.dim).child("Vendo o uso…"));
    if (this.agy.error) return box.child(div().text_color(t.dim).child(this.agy.error));
    return box.children(this.agy.groups.map((g, gi) => v_flex().id(`agy-${gi}`).gap(6).flex_none()
      .child(div().text_size(11.5).text_color(t.muted).child(g.name))
      .children(g.limits.map((l, li) => {
        const when = until(l.reset);
        return this.meter(t, `agy-${gi}-${li}`, l.span, `${pct(l.left)} livre${when ? ` · ${when}` : ""}`, 1 - l.left / 100);
      }))));
  }

  render() {
    const t = theme();
    return v_flex().id("maquinas").track_focus(this.handle).size_full().min_h(0).p(16).gap(12)
      .rounded(8).bg(t.popover).text_size(12.5)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        closeOverlay(props().overlay);
        cx.stop_propagation();
      })
      .child(h_flex().items_center()
        .child(div().flex_1().text_size(15).font_semibold().text_color(t.foreground).child("Máquinas"))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(v_flex().id("maquinas-lista").flex_1().min_h(0).gap(10).overflow_y_scrollbar()
        .children(this.list.map((m) => this.card(t, m)))
        .child(this.usage(t)))
      .child(div().text_size(11).text_color(t.dim)
        .child("Atualiza sozinho enquanto está aberto. O uso do Claude Code não aparece: ele não guarda os limites no PC."));
  }
}
