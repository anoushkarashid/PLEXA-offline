import { useEffect, useRef, useState } from "react";
import { RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, ResponsiveContainer, Tooltip } from "recharts";
import { api, type Connector, type IntegrationRun, type DynStress, type Preset, m, pnlClass } from "./api";
import { Spinner, SectionLabel } from "./ui";
import { IntegrationSankey } from "./viz";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Phase = "idle" | "pulling" | "computing" | "publishing" | "done";
type CStatus = "idle" | "active" | "done";

function stamp() {
  const d = new Date();
  return d.toTimeString().slice(0, 8) + "." + String(d.getMilliseconds()).padStart(3, "0");
}

function ContractChips({ c }: { c: Connector }) {
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      <span className="rounded border border-grey-200 bg-grey-50 px-1.5 py-0.5 font-mono text-[10px] text-grey-600">{c.transport}</span>
      <span className="rounded border border-tcs-300/50 bg-tcs-600/5 px-1.5 py-0.5 font-mono text-[10px] text-tcs-700">{c.contract}</span>
    </div>
  );
}

function StatusDot({ s }: { s: CStatus }) {
  if (s === "active") return <span className="h-2 w-2 animate-pulse rounded-full bg-tcs-500" />;
  if (s === "done") return <span className="grid h-3.5 w-3.5 place-items-center rounded-full bg-seal text-white"><svg width="8" height="8" viewBox="0 0 24 24" fill="none"><path d="M20 6 9 17l-5-5" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg></span>;
  return <span className="h-2 w-2 rounded-full bg-grey-200" />;
}

function PayloadModal({ title, payload, onClose }: { title: string; payload: any; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-tcs-900/40 p-4" onClick={onClose}>
      <div className="max-h-[80vh] w-full max-w-lg overflow-auto rounded-2xl bg-white p-5 shadow-lift" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-display text-sm font-600 text-ink">{title}</h3>
          <button onClick={onClose} className="text-grey-400 hover:text-ink">✕</button>
        </div>
        <div className="space-y-3">
          <div>
            <div className="mb-1 text-[11px] uppercase tracking-wide text-grey-400">Request</div>
            <pre className="overflow-auto rounded-lg bg-tcs-900 p-3 font-mono text-[11px] leading-relaxed text-grey-200">{JSON.stringify(payload.request, null, 2)}</pre>
          </div>
          <div>
            <div className="mb-1 text-[11px] uppercase tracking-wide text-grey-400">Response</div>
            <pre className="overflow-auto rounded-lg bg-tcs-900 p-3 font-mono text-[11px] leading-relaxed text-grey-200">{JSON.stringify(payload.response, null, 2)}</pre>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Integration({ date }: { date?: string }) {
  const [topo, setTopo] = useState<{ node: { name: string; stack: string[] }; sources: Connector[]; consumers: Connector[] } | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [src, setSrc] = useState<Record<string, CStatus>>({});
  const [con, setCon] = useState<Record<string, CStatus>>({});
  const [run, setRun] = useState<IntegrationRun | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [inspect, setInspect] = useState<{ title: string; payload: any } | null>(null);
  const logEnd = useRef<HTMLDivElement>(null);

  useEffect(() => { api.integration().then(setTopo); }, []);
  useEffect(() => { logEnd.current?.scrollIntoView({ behavior: "smooth" }); }, [log]);

  const addLog = (s: string) => setLog((l) => [...l, `${stamp()}  ${s}`]);

  async function runPipeline() {
    if (!topo || phase === "pulling" || phase === "computing" || phase === "publishing") return;
    setSrc(Object.fromEntries(topo.sources.map((s) => [s.id, "idle"])));
    setCon(Object.fromEntries(topo.consumers.map((c) => [c.id, "idle"])));
    setLog([]); setRun(null);
    addLog("▶ pipeline run started · simulated connectors");
    const r = await api.integrationRun(undefined, date);
    setRun(r);

    setPhase("pulling");
    for (const p of r.pulls) {
      setSrc((s) => ({ ...s, [p.id]: "active" }));
      await sleep(360);
      setSrc((s) => ({ ...s, [p.id]: "done" }));
      addLog(`⬇ pulled ${p.contract} · ${p.records.toLocaleString()} rows · ${p.latency_ms}ms`);
    }
    setPhase("computing");
    addLog(`⚙ revalued ${r.compute.records_revalued.toLocaleString()} records · validating against engine`);
    await sleep(900);
    addLog(`⚙ worst ${r.compute.worst_desk} ${r.compute.worst_impact}m · firm ${r.compute.firm_total}m`);

    setPhase("publishing");
    for (const p of r.publishes) {
      setCon((c) => ({ ...c, [p.id]: "active" }));
      await sleep(360);
      setCon((c) => ({ ...c, [p.id]: "done" }));
      addLog(`⬆ published ${p.contract} → ACK ${p.code} · ${p.receipt}`);
    }
    setPhase("done");
    addLog("✓ run complete · lineage persisted");
  }

  if (!topo) return <Spinner label="Loading integration topology…" />;
  const busy = phase === "pulling" || phase === "computing" || phase === "publishing";
  const pullById = (id: string) => run?.pulls.find((p) => p.id === id);
  const pubById = (id: string) => run?.publishes.find((p) => p.id === id);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-breach/30 bg-breach/5 px-4 py-2.5 text-xs text-breach">
        <span><span className="font-600">Simulated connectors</span> · deterministic & seeded — no live systems contacted. Production wires to the real Murex, BigQuery, Pub/Sub and limit endpoints.</span>
        <button onClick={runPipeline} disabled={busy}
          className="rounded-lg bg-tcs-800 px-4 py-1.5 text-xs font-600 text-white hover:bg-tcs-700 disabled:opacity-50">
          {busy ? "Running…" : "▶ Run pipeline"}
        </button>
      </div>

      <div>
        <SectionLabel>Operational data flow · ingestion volume → engine → governed writes</SectionLabel>
        <IntegrationSankey date={date} />
      </div>

      <div className="grid items-start gap-2 lg:grid-cols-[1fr_auto_1fr]">
        {/* sources */}
        <div>
          <SectionLabel>Upstream sources · read</SectionLabel>
          <div className="space-y-2">
            {topo.sources.map((s) => {
              const st = src[s.id] ?? "idle"; const pd = pullById(s.id);
              return (
                <div key={s.id} className="flex items-stretch gap-0">
                  <div className={`flex-1 rounded-l-xl border border-r-0 bg-white p-3 shadow-card transition ${st === "active" ? "border-tcs-500 ring-1 ring-tcs-500/30" : "border-grey-200"}`}>
                    <div className="flex items-center justify-between"><span className="text-[13px] font-600 text-ink">{s.name}</span><StatusDot s={st} /></div>
                    <div className="text-[11px] text-grey-400">{s.system} · {s.reads}</div>
                    <ContractChips c={s} />
                    {st === "done" && pd && (
                      <div className="mt-1.5 flex items-center justify-between text-[11px]">
                        <span className="font-mono text-grey-600">{pd.records.toLocaleString()} rows · {pd.latency_ms}ms</span>
                        <button onClick={() => setInspect({ title: `${s.name} · ${s.contract}`, payload: pd.payload })} className="font-600 text-tcs-600 hover:underline">inspect</button>
                      </div>
                    )}
                  </div>
                  <div className="flex w-10 items-center"><div className={`track w-full ${st === "active" ? "active" : ""}`}><span className="dot" /></div></div>
                </div>
              );
            })}
          </div>
        </div>

        {/* center node */}
        <div className="lg:sticky lg:top-2 lg:w-56">
          <div className={`rounded-2xl border-2 bg-gradient-to-br from-tcs-900 to-tcs-800 p-4 text-white shadow-lift transition ${phase === "computing" ? "border-tcs-500 ring-4 ring-tcs-500/30" : "border-tcs-700"}`}>
            <div className="flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-white/15 text-xs font-700">P&L</span>
              <span className="font-display text-sm font-700">P&L Explain</span>
            </div>
            <div className="mt-3 space-y-1.5">
              {topo.node.stack.map((s, i) => (
                <div key={s} className="flex items-center gap-2 rounded-md bg-white/10 px-2 py-1 text-[11px]">
                  <span className={`h-1.5 w-1.5 rounded-full ${phase === "computing" ? "animate-pulse bg-tcs-300" : "bg-white/40"}`} />
                  <span className="font-mono text-grey-200">{i + 1}.</span>{s}
                </div>
              ))}
            </div>
            {run && phase === "done" && (
              <div className="mt-3 rounded-lg bg-white/10 p-2 text-center">
                <div className="font-mono text-lg font-700">{m(run.compute.firm_total)}</div>
                <div className="text-[10px] text-grey-300">firm under stress</div>
              </div>
            )}
          </div>
        </div>

        {/* consumers */}
        <div>
          <SectionLabel>Downstream consumers · write + ACK</SectionLabel>
          <div className="space-y-2">
            {topo.consumers.map((c) => {
              const st = con[c.id] ?? "idle"; const pd = pubById(c.id);
              return (
                <div key={c.id} className="flex items-stretch gap-0">
                  <div className="flex w-10 items-center"><div className={`track out w-full ${st === "active" ? "active" : ""}`}><span className="dot" /></div></div>
                  <div className={`flex-1 rounded-r-xl border border-l-0 bg-white p-3 shadow-card transition ${st === "active" ? "border-tcs-500 ring-1 ring-tcs-500/30" : st === "done" ? "border-seal/40" : "border-grey-200"}`}>
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] font-600 text-ink">{c.name}</span>
                      {st === "done" ? <span className="rounded-full bg-seal/10 px-1.5 py-0.5 text-[10px] font-700 text-seal">ACK 200</span> : <StatusDot s={st} />}
                    </div>
                    <div className="text-[11px] text-grey-400">{c.system} · {c.writes}</div>
                    <ContractChips c={c} />
                    {st === "done" && pd && (
                      <div className="mt-1.5 flex items-center justify-between text-[11px]">
                        <span className="font-mono text-seal">{pd.receipt}</span>
                        <button onClick={() => setInspect({ title: `${c.name} · ${c.contract}`, payload: pd.payload })} className="font-600 text-tcs-600 hover:underline">inspect</button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* run log */}
      <div>
        <SectionLabel>Run log</SectionLabel>
        <div className="thin h-44 overflow-y-auto rounded-xl border border-tcs-800 bg-tcs-900 p-3 font-mono text-[11px] leading-relaxed text-grey-200">
          {log.length === 0 ? <span className="text-grey-400">idle · press Run pipeline to ingest, revalue and publish</span>
            : log.map((l, i) => <div key={i} className="logline">{l}</div>)}
          <div ref={logEnd} />
        </div>
      </div>

      {inspect && <PayloadModal title={inspect.title} payload={inspect.payload} onClose={() => setInspect(null)} />}
    </div>
  );
}

// --------------------------------------------------------------------------- //
// Dynamic stress: shock controls -> run -> matrix + downstream write-back
// --------------------------------------------------------------------------- //
const AXES = [
  { key: "rates", label: "Rates", unit: "bp", min: -100, max: 100, step: 5 },
  { key: "vol", label: "Vol", unit: "pts", min: 0, max: 25, step: 1 },
  { key: "credit", label: "Credit", unit: "bp", min: 0, max: 150, step: 5 },
  { key: "equity", label: "Equity", unit: "%", min: -25, max: 10, step: 1 },
  { key: "fx", label: "FX", unit: "%", min: -10, max: 10, step: 1 },
] as const;

export function StressDynamic({ date }: { date?: string }) {
  const [shocks, setShocks] = useState<Record<string, number>>({ rates: 50, vol: 5, credit: 25, equity: -5, fx: 2 });
  const [presets, setPresets] = useState<Preset[]>([]);
  const [st, setSt] = useState<DynStress | null>(null);
  const [run, setRun] = useState<IntegrationRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastRun, setLastRun] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { api.stressPresets().then((r) => setPresets(r.presets)); }, []);
  useEffect(() => { api.stressRun(shocks, date).then(setSt); }, [date]);

  const runStress = async () => {
    setBusy(true); setErr(null);
    try {
      const s = await api.stressRun(shocks, date);
      setSt(s);
      const r = await api.integrationRun(shocks, date).catch(() => null);
      if (r) setRun(r);
      const n = r?.publishes.filter((p) => ["limits", "alerts", "frtb", "cro"].includes(p.id)).length ?? 0;
      setLastRun(`${new Date().toLocaleTimeString()} · firm impact ${m(s.firm_total)} · published to ${n} consumers`);
    } catch (e: any) {
      setErr("Stress run failed — " + (e?.message || "request error") + ". Check the backend is running, then retry.");
    } finally { setBusy(false); }
  };

  const downstream = run?.publishes.filter((p) => ["limits", "alerts", "frtb", "cro"].includes(p.id)) ?? [];
  const minImpact = st ? Math.min(...st.rows.map((r) => r.impact), -0.01) : -1;
  const axisData = st ? AXES.map((a) => ({ axis: a.label, value: Math.round(Math.abs(st.rows.reduce((s, r) => s + (r.contrib[a.key] || 0), 0)) * 10) / 10 })) : [];

  return (
    <div className="space-y-5">
      {/* controls */}
      <div className="rounded-2xl border border-grey-200 bg-white p-5 shadow-card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <SectionLabel>Shock controls</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <button key={p.id} onClick={() => setShocks(p.shocks)}
                className="rounded-lg border border-grey-200 bg-white px-3 py-1.5 text-xs font-600 text-grey-600 hover:border-tcs-300 hover:text-tcs-800">{p.name}</button>
            ))}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {AXES.map((ax) => (
            <div key={ax.key}>
              <div className="mb-1 flex items-baseline justify-between">
                <span className="text-xs font-600 text-ink">{ax.label}</span>
                <span className="font-mono text-xs text-tcs-700">{shocks[ax.key] > 0 ? "+" : ""}{shocks[ax.key]}{ax.unit}</span>
              </div>
              <input type="range" min={ax.min} max={ax.max} step={ax.step} value={shocks[ax.key]}
                onChange={(e) => setShocks((s) => ({ ...s, [ax.key]: Number(e.target.value) }))}
                className="w-full accent-tcs-700" />
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between">
          <span className="text-[11px] text-grey-400">Shocks apply to engine factor sensitivities · deterministic · stressed Value-at-Risk (VaR) reconciles to firm total</span>
          <button onClick={runStress} disabled={busy}
            className="rounded-lg bg-tcs-800 px-5 py-2 text-sm font-600 text-white hover:bg-tcs-700 disabled:opacity-50">
            {busy ? "Running…" : "Run stress & publish"}
          </button>
        </div>
        {err && <div className="mt-3 rounded-lg border border-neg/30 bg-neg/5 px-3 py-2 text-[12px] text-neg">{err}</div>}
        {lastRun && !err && <div className="mt-3 rounded-lg border border-seal/30 bg-seal/5 px-3 py-2 text-[12px] font-600 text-seal">✓ Stress run complete · {lastRun}</div>}
      </div>

      {!st ? <Spinner label="Running scenario shocks…" /> : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-grey-200 bg-white p-4 shadow-card"><div className="text-[11px] uppercase tracking-wide text-grey-400">Firm impact</div><div className={`mt-1 font-mono text-2xl font-600 ${pnlClass(st.firm_total)}`}>{m(st.firm_total)}</div></div>
            <div className="rounded-xl border border-grey-200 bg-white p-4 shadow-card"><div className="text-[11px] uppercase tracking-wide text-grey-400">Worst desk</div><div className="mt-1 font-mono text-2xl font-600 text-ink">{st.worst_desk}</div><div className={`font-mono text-xs ${pnlClass(st.worst_impact)}`}>{m(st.worst_impact)}</div></div>
            <div className="rounded-xl border border-grey-200 bg-white p-4 shadow-card"><div className="text-[11px] uppercase tracking-wide text-grey-400">Breach under stress</div><div className={`mt-1 font-mono text-2xl font-600 ${st.breaches_under_stress.length ? "text-breach" : "text-pos"}`}>{st.breaches_under_stress.length} desk(s)</div></div>
          </div>

          <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
            <div className="rounded-xl border border-grey-200 bg-white p-5 shadow-card">
              <SectionLabel>Firm exposure by shock axis ($m)</SectionLabel>
              <ResponsiveContainer width="100%" height={240}>
                <RadarChart data={axisData} outerRadius={88}>
                  <PolarGrid stroke="#E2E8F0" />
                  <PolarAngleAxis dataKey="axis" tick={{ fontSize: 11, fill: "#4A5568" }} />
                  <PolarRadiusAxis tick={{ fontSize: 9, fill: "#94A3B8" }} angle={90} />
                  <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }} formatter={(v: number) => [`$${v}m`, "impact"]} />
                  <Radar dataKey="value" stroke="#1B365D" fill="#1B365D" fillOpacity={0.18} strokeWidth={2} />
                </RadarChart>
              </ResponsiveContainer>
              <p className="text-center text-[11px] text-grey-400">Absolute firm P&L impact attributable to each shock axis</p>
            </div>

            <div>
              <SectionLabel>Stressed P&L matrix · contribution by shock axis ($m)</SectionLabel>
            <div className="overflow-hidden rounded-xl border border-grey-200 bg-white shadow-card">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-grey-200 bg-grey-50 text-left text-[11px] uppercase tracking-wide text-grey-400">
                  <th className="px-4 py-3 font-500">Desk</th>{AXES.map((a) => <th key={a.key} className="px-3 py-3 text-right font-500">{a.label}</th>)}<th className="px-4 py-3 text-right font-500">Impact ($m)</th><th className="px-4 py-3 text-right font-500">Stressed VaR ($m)</th><th className="px-4 py-3 text-center font-500">Status</th>
                </tr></thead>
                <tbody>{st.rows.map((r) => (
                  <tr key={r.id} className={`border-b border-grey-100 last:border-0 ${r.breach_under_stress ? "bg-breach/[0.03]" : ""}`}>
                    <td className="px-4 py-3 font-500 text-ink">{r.desk}</td>
                    {AXES.map((a) => { const v = r.contrib[a.key]; const al = Math.min(Math.abs(v) / Math.abs(minImpact), 1); return (
                      <td key={a.key} className={`px-3 py-3 text-right font-mono text-[12px] ${pnlClass(v)}`} style={{ background: v < 0 ? `rgba(194,69,59,${al * 0.22})` : v > 0 ? `rgba(14,143,110,${al * 0.18})` : undefined }}>{v === 0 ? "·" : v.toFixed(1)}</td>
                    ); })}
                    <td className={`px-4 py-3 text-right font-mono font-600 ${pnlClass(r.impact)}`}>{m(r.impact)}</td>
                    <td className="px-4 py-3 text-right font-mono text-grey-600">${r.stressed_var.toFixed(0)}m<span className="text-grey-300">/{r.var_limit.toFixed(0)}</span></td>
                    <td className="px-4 py-3 text-center"><span className={`rounded-full px-2 py-0.5 text-[11px] font-600 ${r.breach_under_stress ? "bg-breach/10 text-breach" : "bg-pos/10 text-pos"}`}>{r.breach_under_stress ? "Breach" : "OK"}</span></td>
                  </tr>))}
                </tbody>
              </table>
            </div>
            </div>
          </div>

          {run && (
            <div>
              <SectionLabel>Published downstream · write-back with acknowledgement</SectionLabel>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {downstream.map((p) => (
                  <div key={p.id} className="rounded-xl border border-seal/30 bg-white p-3 shadow-card">
                    <div className="flex items-center justify-between"><span className="text-[13px] font-600 text-ink">{p.name}</span><span className="rounded-full bg-seal/10 px-1.5 py-0.5 text-[10px] font-700 text-seal">ACK 200</span></div>
                    <div className="mt-1 font-mono text-[11px] text-grey-400">{p.contract}</div>
                    <div className="mt-1.5 text-[12px] text-seal">{p.receipt}</div>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-grey-400">Stress run writes stressed utilisation to the limit framework and emits a breach event to Pub/Sub — closing the loop back into the bank's controls.</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
