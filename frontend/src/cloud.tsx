import { useEffect, useState } from "react";
import { AreaChart, Area, LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { api, type Connectivity, type Observability, type IacFile } from "./api";
import { Spinner, SectionLabel, StatTile } from "./ui";

type Tab = "connectivity" | "observability" | "iac";
const kindColor: Record<string, string> = { Compute: "#1B365D", GenAI: "#0E8F6E", Data: "#004B87", Messaging: "#D98A1F", Security: "#4A5568", Platform: "#7C5CBF" };

function ConnPanel({ date }: { date?: string }) {
  const [c, setC] = useState<Connectivity | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => { setBusy(true); api.connectivity(date).then((r) => { setC(r); setBusy(false); }); };
  useEffect(load, [date]);
  if (!c) return <Spinner label="Probing components…" />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-tcs-300/40 bg-tcs-800/5 p-3 text-xs text-tcs-800">
        <span><span className="font-600">{c.healthy}/{c.total} components healthy.</span> Vertex AI is pinged live when a key is configured; the data-plane is simulated in demo and provisioned by the Terraform under Infrastructure as Code.</span>
        <button onClick={load} disabled={busy} className="rounded-lg bg-tcs-800 px-3 py-1.5 text-xs font-600 text-white hover:bg-tcs-700 disabled:opacity-50">{busy ? "Checking…" : "↻ Run health check"}</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {c.components.map((x) => (
          <div key={x.id} className="rounded-xl border border-grey-200 bg-white p-4 shadow-card">
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: kindColor[x.kind] }} /><span className="text-[13px] font-600 text-ink">{x.name}</span></div>
                <div className="mt-0.5 text-[11px] text-grey-400">{x.kind} · {x.region}</div>
              </div>
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-700 ${x.status === "live" ? "bg-seal/10 text-seal" : x.status === "error" ? "bg-neg/10 text-neg" : "bg-pos/10 text-pos"}`}>{x.status === "live" ? "LIVE" : x.status === "error" ? "ERROR" : "HEALTHY"}</span>
            </div>
            <div className="mt-2 text-[12px] text-grey-600">{x.role}</div>
            <div className="mt-2 flex items-center justify-between border-t border-grey-100 pt-2 text-[11px]">
              <span className="font-mono text-ink">{x.latency_ms}ms</span>
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-600 ${x.mode === "live" ? "bg-seal/10 text-seal" : "bg-grey-100 text-grey-500"}`}>{x.mode}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ObsPanel({ date }: { date?: string }) {
  const [o, setO] = useState<Observability | null>(null);
  useEffect(() => { api.observability(date).then(setO); }, [date]);
  if (!o) return <Spinner label="Loading telemetry…" />;
  const cacheData = o.series.map((s) => ({ t: s.t, hit: Math.round(s.cache_hit * 100) }));
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Explains / day" value={o.requests.toLocaleString()} sub="grounded narrations" />
        <StatTile label="p95 latency" value={`${o.p95_ms}ms`} sub={`p50 ${o.p50_ms} · p99 ${o.p99_ms}`} tone={o.p95_ms < 1000 ? "pos" : "neg"} />
        <StatTile label="Semantic cache" value={`${Math.round(o.cache_hit_rate * 100)}%`} sub="AlloyDB pgvector hit rate" tone="pos" />
        <StatTile label="GenAI spend / day" value={`$${o.cost_usd}`} sub={`$${o.cost_uncached_usd} uncached · ${o.savings_pct}% saved`} tone="pos" />
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <div className="rounded-xl border border-grey-200 bg-white p-4 shadow-card"><div className="text-[11px] uppercase tracking-wide text-grey-400">Cost per explain</div><div className="mt-1 font-mono text-xl font-600 text-ink">${o.cost_per_explain_usd.toFixed(6)}</div></div>
        <div className="rounded-xl border border-grey-200 bg-white p-4 shadow-card"><div className="text-[11px] uppercase tracking-wide text-grey-400">Figures validated</div><div className="mt-1 font-mono text-xl font-600 text-seal">{o.figures_validated.toLocaleString()}</div></div>
        <div className="rounded-xl border border-grey-200 bg-white p-4 shadow-card"><div className="text-[11px] uppercase tracking-wide text-grey-400">Ungrounded blocked</div><div className="mt-1 font-mono text-xl font-600 text-neg">{o.ungrounded_blocked.toLocaleString()}</div></div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-grey-200 bg-white p-5 shadow-card">
          <SectionLabel>Latency · p50 / p95 (ms) vs 1s SLO</SectionLabel>
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={o.series} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
              <XAxis dataKey="t" tick={{ fontSize: 10, fill: "#94A3B8" }} tickLine={false} axisLine={false} interval={2} />
              <YAxis tick={{ fontSize: 10, fill: "#94A3B8" }} tickLine={false} axisLine={false} width={40} />
              <ReferenceLine y={1000} stroke="#D98A1F" strokeDasharray="4 3" label={{ value: "SLO", fontSize: 10, fill: "#D98A1F" }} />
              <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }} />
              <Line type="monotone" dataKey="p50" name="p50" stroke="#004B87" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="p95" name="p95" stroke="#1B365D" strokeWidth={1.5} strokeDasharray="4 3" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="rounded-xl border border-grey-200 bg-white p-5 shadow-card">
          <SectionLabel>Semantic-cache hit rate (%)</SectionLabel>
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={cacheData} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
              <defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0E8F6E" stopOpacity={0.3} /><stop offset="100%" stopColor="#0E8F6E" stopOpacity={0} /></linearGradient></defs>
              <XAxis dataKey="t" tick={{ fontSize: 10, fill: "#94A3B8" }} tickLine={false} axisLine={false} interval={2} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: "#94A3B8" }} tickLine={false} axisLine={false} width={32} />
              <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }} formatter={(v: number) => [`${v}%`, "cache hit"]} />
              <Area type="monotone" dataKey="hit" stroke="#0E8F6E" strokeWidth={2} fill="url(#cg)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="rounded-xl border border-grey-200 bg-white p-5 shadow-card">
        <SectionLabel>Token throughput / hour</SectionLabel>
        <ResponsiveContainer width="100%" height={170}>
          <BarChart data={o.series} margin={{ top: 8, right: 8, left: -4, bottom: 0 }}>
            <XAxis dataKey="t" tick={{ fontSize: 10, fill: "#94A3B8" }} tickLine={false} axisLine={false} interval={1} />
            <YAxis tick={{ fontSize: 10, fill: "#94A3B8" }} tickLine={false} axisLine={false} width={46} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
            <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }} formatter={(v: number) => [v.toLocaleString(), "tokens"]} />
            <Bar dataKey="tokens" fill="#004B87" fillOpacity={0.7} radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function IacPanel() {
  const [files, setFiles] = useState<IacFile[] | null>(null);
  const [sel, setSel] = useState(0);
  useEffect(() => { api.iac().then((r) => setFiles(r.files)); }, []);
  if (!files) return <Spinner label="Loading infrastructure…" />;
  const groups = [...new Set(files.map((f) => f.group))];
  const active = files[sel];
  const tfFiles = files.filter((f) => f.lang === "hcl" || f.name.endsWith(".tf")).length;
  const resourceCount = files.reduce((n, f) => n + (f.content.match(/\bresource\s+"/g)?.length || 0), 0);
  const copy = () => navigator.clipboard?.writeText(active.content);
  const download = () => {
    const blob = new Blob([active.content], { type: "text/plain" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = active.name; a.click(); URL.revokeObjectURL(a.href);
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-tcs-300/40 bg-tcs-800/5 p-3 text-xs text-tcs-800">
        <span><span className="font-600">Review-ready Infrastructure as Code.</span> The actual Terraform, BigQuery/AlloyDB schemas and message contracts that provision the stack — generated from the platform config, not hand-written.</span>
        <span className="shrink-0 font-mono text-[11px] text-grey-500">{files.length} files · {tfFiles} .tf · {resourceCount} resources · fmt clean</span>
      </div>
      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <div className="space-y-3">
          {groups.map((g) => (
            <div key={g}>
              <div className="mb-1 text-[11px] font-600 uppercase tracking-wide text-grey-400">{g}</div>
              <div className="space-y-0.5">
                {files.map((f, i) => f.group === g && (
                  <button key={f.name} onClick={() => setSel(i)} className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition ${sel === i ? "bg-tcs-800 font-600 text-white" : "text-grey-600 hover:bg-grey-100"}`}>
                    <span className="font-mono text-[10px] opacity-60">{f.lang}</span>{f.name}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="overflow-hidden rounded-xl border border-tcs-800 bg-tcs-900 shadow-card">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-2">
            <span className="font-mono text-xs text-grey-200">{active.name}</span>
            <div className="flex items-center gap-2">
              <button onClick={copy} className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-600 text-grey-200 hover:bg-white/20">Copy</button>
              <button onClick={download} className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-600 text-grey-200 hover:bg-white/20">Download</button>
              <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[10px] text-grey-300">{active.lang}</span>
            </div>
          </div>
          <pre className="thin max-h-[560px] overflow-auto p-4 font-mono text-[12px] leading-relaxed text-grey-200">{active.content}</pre>
        </div>
      </div>
    </div>
  );
}

export function CloudConsole({ date }: { date?: string }) {
  const [tab, setTab] = useState<Tab>("connectivity");
  const tabs: { id: Tab; label: string }[] = [
    { id: "connectivity", label: "Connectivity" },
    { id: "observability", label: "AI Observability" },
    { id: "iac", label: "Infrastructure as Code" },
  ];
  return (
    <div className="space-y-5">
      <div className="flex gap-1 rounded-lg border border-grey-200 bg-white p-1 shadow-card">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={`flex-1 rounded-md px-3 py-1.5 text-sm font-600 transition ${tab === t.id ? "bg-tcs-800 text-white" : "text-grey-600 hover:bg-grey-100"}`}>{t.label}</button>
        ))}
      </div>
      {tab === "connectivity" && <ConnPanel date={date} />}
      {tab === "observability" && <ObsPanel date={date} />}
      {tab === "iac" && <IacPanel />}
    </div>
  );
}
