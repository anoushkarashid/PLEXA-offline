import { useEffect, useRef, useState } from "react";
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
  BarChart, Bar, Cell, ReferenceLine, LineChart, Line, Legend, ComposedChart, Scatter,
} from "recharts";
import { type Narration, type Stage, type Desk, type IntradayPoint, type HistoryResp, type BacktestResp, m, pnlHex } from "./api";

export function useCountUp(target: number, ms = 900) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0; const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min((now - start) / ms, 1);
      setV(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

function useTypewriter(text: string, active: boolean, cps = 90) {
  const [out, setOut] = useState("");
  useEffect(() => {
    if (!active) { setOut(""); return; }
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setOut(text); return; }
    let i = 0; setOut("");
    const id = setInterval(() => {
      i += Math.max(1, Math.round(cps / 20));
      setOut(text.slice(0, i));
      if (i >= text.length) clearInterval(id);
    }, 50);
    return () => clearInterval(id);
  }, [text, active, cps]);
  return out;
}

export function GroundedSeal({ n }: { n: Narration }) {
  if (n.grounded)
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-seal/30 bg-seal/10 px-2.5 py-1 text-[11px] font-600 text-seal">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none"><path d="M20 6 9 17l-5-5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
        Grounded · {n.mode === "gemini" ? "Gemini" : "engine"} · figures validated
      </span>
    );
  return <span className="inline-flex items-center gap-1.5 rounded-full border border-neg/30 bg-neg/10 px-2.5 py-1 text-[11px] font-600 text-neg">Rejected · {n.violations.length} ungrounded blocked</span>;
}

function AgentIcon({ icon }: { icon: string }) {
  const p = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (icon === "database") return <svg {...p}><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" /><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></svg>;
  if (icon === "shield") return <svg {...p}><path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z" /><path d="m9 12 2 2 4-4" /></svg>;
  if (icon === "globe") return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.5 2.5 15 0 18M12 3c-2.5 2.5-2.5 15 0 18" /></svg>;
  if (icon === "activity") return <svg {...p}><path d="M3 12h4l3 8 4-16 3 8h4" /></svg>;
  if (icon === "zap") return <svg {...p}><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg>;
  return <svg {...p}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3" /></svg>;
}

type Status = "pending" | "running" | "done";

export function AgentPipeline({ stages, summary, runKey }: { stages: Stage[]; summary: Narration; runKey: string | number }) {
  const [statuses, setStatuses] = useState<Status[]>([]);
  const [showSummary, setShowSummary] = useState(false);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    timers.current.forEach(clearTimeout); timers.current = [];
    setStatuses(stages.map(() => "pending")); setShowSummary(false);
    const STEP = 720;
    stages.forEach((_, i) => {
      timers.current.push(window.setTimeout(() => setStatuses((s) => s.map((v, k) => (k === i ? "running" : v))), i * STEP + 100));
      timers.current.push(window.setTimeout(() => setStatuses((s) => s.map((v, k) => (k === i ? "done" : v))), i * STEP + STEP));
    });
    timers.current.push(window.setTimeout(() => setShowSummary(true), stages.length * STEP + 150));
    return () => timers.current.forEach(clearTimeout);
  }, [runKey, stages]);

  const done = statuses.filter((s) => s === "done").length;
  const total = stages.length + 1;
  const validated = stages.filter((s, i) => statuses[i] === "done" && s.grounded).length + (showSummary && summary.grounded ? 1 : 0);
  const streamed = useTypewriter(summary.narrative, showSummary);

  return (
    <div className="rounded-2xl border border-grey-200 bg-white p-5 shadow-card">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2"><span className={`absolute h-2 w-2 rounded-full ${done < total ? "animate-ping bg-tcs-500" : "bg-seal"}`} /><span className={`h-2 w-2 rounded-full ${done < total ? "bg-tcs-600" : "bg-seal"}`} /></span>
          <h3 className="font-display text-sm font-600 text-ink">Agent orchestration</h3>
        </div>
        <span className="font-mono text-[11px] text-grey-400">{validated} figures validated · {done + (showSummary ? 1 : 0)}/{total} agents</span>
      </div>

      <div className="relative space-y-2.5 pl-7">
        <div className="absolute left-[11px] top-2 bottom-2 w-px bg-grey-200" />
        <div className="absolute left-[11px] top-2 w-px bg-tcs-600 transition-all duration-700" style={{ height: `${(Math.min(done, stages.length) / total) * 100}%` }} />
        {stages.map((s, i) => {
          const st = statuses[i] ?? "pending";
          return (
            <div key={s.id} className={`relative transition-opacity duration-300 ${st === "pending" ? "opacity-40" : "opacity-100"}`}>
              <div className={`absolute -left-7 grid h-[22px] w-[22px] place-items-center rounded-full border-2 transition ${st === "done" ? "border-seal bg-seal text-white" : st === "running" ? "border-tcs-600 bg-white text-tcs-600" : "border-grey-200 bg-white text-grey-400"}`}>
                {st === "done" ? <svg width="11" height="11" viewBox="0 0 24 24" fill="none"><path d="M20 6 9 17l-5-5" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  : st === "running" ? <span className="h-2.5 w-2.5 animate-spin rounded-full border-2 border-tcs-300 border-t-tcs-600" /> : <AgentIcon icon={s.icon} />}
              </div>
              <div className="rounded-xl border border-grey-100 bg-grey-50 px-3.5 py-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[13px] font-600 text-ink"><AgentIcon icon={s.icon} />{s.name}</span>
                  <span className="font-mono text-[10px] text-grey-400">{st === "running" ? "analysing…" : st === "done" ? "complete" : "queued"}</span>
                </div>
                {(st === "running" || st === "done") && s.trace && (
                  <div className="mt-1 font-mono text-[10px] text-tcs-500">↳ {s.trace}</div>
                )}
                {st === "done" && <p className="rise mt-1.5 text-[13px] leading-relaxed text-grey-600">{s.finding}</p>}
                {st === "done" && s.sources && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {s.sources.map((src) => (
                      <span key={src} className="inline-flex items-center gap-1 rounded-md border border-tcs-300/50 bg-tcs-600/5 px-1.5 py-0.5 text-[10px] text-tcs-700">
                        <svg width="9" height="9" viewBox="0 0 24 24" fill="none"><path d="M4 4h11l5 5v11H4z" stroke="currentColor" strokeWidth="2" /></svg>{src}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        <div className={`relative transition-opacity duration-300 ${showSummary ? "opacity-100" : "opacity-40"}`}>
          <div className={`absolute -left-7 grid h-[22px] w-[22px] place-items-center rounded-full border-2 ${showSummary ? "border-tcs-800 bg-tcs-800 text-white" : "border-grey-200 bg-white text-grey-400"}`}><AgentIcon icon="synth" /></div>
          <div className="overflow-hidden rounded-xl border border-tcs-800/20 bg-gradient-to-br from-tcs-800/[0.06] to-tcs-600/[0.03] px-3.5 py-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[13px] font-600 text-tcs-800"><AgentIcon icon="synth" />Synthesizer · Executive Voice</span>
              {showSummary && <GroundedSeal n={summary} />}
            </div>
            {showSummary
              ? <p className="mt-2 text-[15px] leading-relaxed text-ink">{streamed}{streamed.length < summary.narrative.length && <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-tcs-600 align-middle" />}</p>
              : <p className="mt-2 text-[13px] text-grey-400">awaiting upstream findings…</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

// ----- Charts ----- //
export function IntradayChart({ data, height = 200 }: { data: IntradayPoint[]; height?: number }) {
  const col = pnlHex(data[data.length - 1]?.pnl ?? 0);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <defs><linearGradient id="ig" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={col} stopOpacity={0.28} /><stop offset="100%" stopColor={col} stopOpacity={0} /></linearGradient></defs>
        <XAxis dataKey="t" tick={{ fontSize: 10, fill: "#94A3B8" }} tickLine={false} axisLine={false} interval={2} />
        <YAxis tick={{ fontSize: 10, fill: "#94A3B8" }} tickLine={false} axisLine={false} width={40} />
        <ReferenceLine y={0} stroke="#E2E8F0" />
        <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }} formatter={(v: number) => [m(v), "P&L"]} labelStyle={{ color: "#94A3B8" }} />
        <Area type="monotone" dataKey="pnl" stroke={col} strokeWidth={2} fill="url(#ig)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function TrendChart({ data, height = 200 }: { data: HistoryResp["firm"]; height?: number }) {
  const d = data.map((x) => ({ ...x, label: x.date.slice(5) }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={d} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <XAxis dataKey="label" tick={{ fontSize: 9, fill: "#94A3B8" }} tickLine={false} axisLine={false} interval={3} />
        <YAxis tick={{ fontSize: 10, fill: "#94A3B8" }} tickLine={false} axisLine={false} width={40} />
        <ReferenceLine y={0} stroke="#E2E8F0" />
        <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }} formatter={(v: number, n) => [m(v), n]} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Line type="monotone" dataKey="pnl" name="P&L" stroke="#1B365D" strokeWidth={2} dot={false} />
        <Line type="monotone" dataKey="unexplained" name="Unexplained" stroke="#D98A1F" strokeWidth={1.5} strokeDasharray="4 3" dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function BacktestChart({ bt, height = 210 }: { bt: BacktestResp; height?: number }) {
  const d = bt.series.map((x) => ({ ...x, label: x.date.slice(5), exc: x.exception ? x.pnl : null }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={d} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <XAxis dataKey="label" tick={{ fontSize: 9, fill: "#94A3B8" }} tickLine={false} axisLine={false} interval={4} />
        <YAxis tick={{ fontSize: 10, fill: "#94A3B8" }} tickLine={false} axisLine={false} width={40} />
        <ReferenceLine y={0} stroke="#E2E8F0" />
        <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }} formatter={(v: number, n) => [m(v), n === "pnl" ? "Daily P&L" : n === "var_lower" ? "VaR (1d)" : "Exception"]} />
        <Bar dataKey="pnl" radius={[2, 2, 2, 2]}>{d.map((x, i) => <Cell key={i} fill={pnlHex(x.pnl)} fillOpacity={0.7} />)}</Bar>
        <Line type="stepAfter" dataKey="var_lower" name="VaR (1d)" stroke="#C2453B" strokeWidth={1.5} dot={false} />
        <Scatter dataKey="exc" name="Exception" fill="#C2453B" shape="circle" />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function VarGauge({ d }: { d: Desk }) {
  const w = (Math.min(d.var_utilisation, 1.4) / 1.4) * 100;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between"><span className="text-[11px] uppercase tracking-wide text-grey-400">VaR utilisation</span><span className={`font-mono text-sm font-600 ${d.breach ? "text-breach" : "text-ink"}`}>{Math.round(d.var_utilisation * 100)}%</span></div>
      <div className="relative h-2.5 w-full rounded-full bg-grey-100"><div className="absolute top-[-3px] h-[16px] w-px bg-grey-400" style={{ left: "71.4%" }} /><div className={`h-full rounded-full transition-all duration-700 ${d.breach ? "bg-breach" : "bg-tcs-600"}`} style={{ width: `${w}%` }} /></div>
      <div className="mt-1 flex justify-between text-[10px] text-grey-400"><span className="font-mono">${d.var_used.toFixed(1)}m used</span><span className="font-mono">${d.var_limit.toFixed(1)}m limit</span></div>
    </div>
  );
}

export function WaterfallBridge({ attribution }: { attribution: Record<string, number> }) {
  let cum = 0;
  const data = Object.entries(attribution).map(([name, v]) => { const from = cum; cum += v; return { name, range: [from, cum] as [number, number], v }; });
  data.push({ name: "Total", range: [0, cum] as [number, number], v: cum });
  return (
    <ResponsiveContainer width="100%" height={230}>
      <BarChart data={data} margin={{ top: 6, right: 8, left: -10, bottom: 0 }}>
        <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#94A3B8" }} tickLine={false} axisLine={false} interval={0} angle={-18} textAnchor="end" height={42} />
        <YAxis tick={{ fontSize: 10, fill: "#94A3B8" }} tickLine={false} axisLine={false} width={42} />
        <ReferenceLine y={0} stroke="#CBD5E1" />
        <Tooltip cursor={{ fill: "rgba(27,54,93,0.04)" }} contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }} formatter={(_v, _n, p: any) => [m(p.payload.v), p.payload.name]} />
        <Bar dataKey="range" radius={[3, 3, 3, 3]}>{data.map((d, i) => <Cell key={i} fill={d.name === "Total" ? "#1B365D" : pnlHex(d.v)} fillOpacity={d.name === "Total" ? 1 : 0.78} />)}</Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function StatTile({ label, value, sub, tone = "ink" }: { label: string; value: string; sub?: string; tone?: "ink" | "pos" | "neg" }) {
  const c = tone === "pos" ? "text-pos" : tone === "neg" ? "text-neg" : "text-ink";
  return <div className="rounded-xl border border-grey-200 bg-white p-4 shadow-card"><div className="text-[11px] uppercase tracking-wide text-grey-400">{label}</div><div className={`mt-1 font-mono text-2xl font-600 ${c}`}>{value}</div>{sub && <div className="mt-0.5 text-xs text-grey-400">{sub}</div>}</div>;
}

export function Spinner({ label }: { label: string }) {
  return <div className="flex items-center gap-2 text-sm text-grey-400"><span className="h-3 w-3 animate-spin rounded-full border-2 border-grey-200 border-t-tcs-600" />{label}</div>;
}
export function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div className="mb-3 font-display text-xs font-600 uppercase tracking-[0.14em] text-grey-400">{children}</div>;
}
