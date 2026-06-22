import { useEffect, useRef, useState } from "react";
import { api, type Book, type Desk, type Stage, type Narration, type Position, type Feed, type HistoryResp, type BacktestResp, type StressResp, m, bn, pnlClass, pnlHex } from "./api";
import {
  AgentPipeline, IntradayChart, TrendChart, BacktestChart, WaterfallBridge, VarGauge,
  Spinner, SectionLabel, useCountUp,
} from "./ui";
import { DriverTornado } from "./viz";
import { AreaChart, Area, ResponsiveContainer } from "recharts";

function Sparkline({ d }: { d: Desk }) {
  return (
    <ResponsiveContainer width={84} height={28}>
      <AreaChart data={d.intraday} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
        <defs><linearGradient id={`s${d.id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={pnlHex(d.total_pnl)} stopOpacity={0.3} /><stop offset="100%" stopColor={pnlHex(d.total_pnl)} stopOpacity={0} /></linearGradient></defs>
        <Area type="monotone" dataKey="pnl" stroke={pnlHex(d.total_pnl)} strokeWidth={1.5} fill={`url(#s${d.id})`} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function FeedStrip({ feeds }: { feeds: Feed[] }) {
  const dot = (s: string) => (s === "ok" ? "bg-pos" : s === "degraded" ? "bg-breach" : "bg-neg");
  return (
    <div className="flex flex-wrap gap-2">
      {feeds.map((f) => (
        <span key={f.id} className="inline-flex items-center gap-1.5 rounded-lg border border-grey-200 bg-white px-2.5 py-1.5 text-[11px] shadow-card">
          <span className={`h-1.5 w-1.5 rounded-full ${dot(f.status)}`} />
          <span className="font-500 text-ink">{f.name}</span>
          <span className="font-mono text-grey-400">{f.latency_ms.toFixed(0)}ms</span>
        </span>
      ))}
    </div>
  );
}

function HeatCell({ d, max, onClick }: { d: Desk; max: number; onClick: () => void }) {
  const intensity = Math.min(Math.abs(d.total_pnl) / max, 1);
  const bg = d.total_pnl >= 0 ? `rgba(14,143,110,${0.08 + intensity * 0.4})` : `rgba(194,69,59,${0.08 + intensity * 0.4})`;
  return (
    <button onClick={onClick} style={{ background: bg }} className={`group relative flex flex-col rounded-xl border p-4 text-left transition hover:shadow-lift ${d.breach ? "border-breach ring-2 ring-breach/40" : "border-grey-200"}`}>
      <div className="flex items-center justify-between"><span className="text-sm font-600 text-ink">{d.name}</span><Sparkline d={d} /></div>
      <div className={`mt-1 font-mono text-xl font-600 ${pnlClass(d.total_pnl)}`}>{m(d.total_pnl)}</div>
      <div className="mt-1 flex items-center gap-2 text-[11px] text-grey-600"><span>unexpl. <span className={`font-mono ${pnlClass(d.unexplained)}`}>{m(d.unexplained)}</span></span><span className="text-grey-400">·</span><span>{d.dominant}</span></div>
      {d.breach && <span className="absolute right-2 top-2 rounded-full bg-breach px-1.5 py-0.5 text-[9px] font-700 uppercase text-white">breach</span>}
    </button>
  );
}

export function Dashboard({ book, date, onPick }: { book: Book; date?: string; onPick: (id: string) => void }) {
  const [inv, setInv] = useState<{ stages: Stage[]; summary: Narration } | null>(null);
  const [hist, setHist] = useState<HistoryResp | null>(null);
  const [bt, setBt] = useState<BacktestResp | null>(null);
  const [feeds, setFeeds] = useState<Feed[]>([]);
  const [runKey, setRunKey] = useState(0);
  const max = Math.max(...book.desks.map((d) => Math.abs(d.total_pnl)), 0.01);
  const firm = useCountUp(book.firm_total_pnl);

  useEffect(() => {
    api.investigate(undefined, date).then((r) => { setInv(r); setRunKey((k) => k + 1); });
    api.history(date, 20).then(setHist);
    api.backtest(date, 40).then(setBt);
    api.feeds(date).then((r) => setFeeds(r.feeds));
  }, [book.business_date, date]);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-grey-200 bg-gradient-to-br from-tcs-900 to-tcs-800 p-5 text-white shadow-card">
          <div className="text-[11px] uppercase tracking-wide text-grey-300">Firm P&L · {book.business_date}</div>
          <div className="mt-1 font-mono text-4xl font-700">{firm >= 0 ? "+" : "−"}${Math.abs(firm).toFixed(1)}m</div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-white/10 py-2"><div className="font-mono text-sm font-600">{m(book.firm_unexplained)}</div><div className="text-[10px] text-grey-300">unexplained</div></div>
            <div className="rounded-lg bg-white/10 py-2"><div className="font-mono text-sm font-600">{bn(book.firm_gross)}</div><div className="text-[10px] text-grey-300">gross book</div></div>
            <div className="rounded-lg bg-white/10 py-2"><div className={`font-mono text-sm font-600 ${book.breach_desks.length ? "text-breach" : ""}`}>{book.breach_desks.length}</div><div className="text-[10px] text-grey-300">VaR breaches</div></div>
          </div>
        </div>
        <div className="rounded-2xl border border-grey-200 bg-white p-5 shadow-card lg:col-span-2">
          <SectionLabel>Intraday firm P&L · London session ($m)</SectionLabel>
          <IntradayChart data={book.firm_intraday} height={188} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-grey-200 bg-white p-5 shadow-card">
          <SectionLabel>20-day P&L trend ($m)</SectionLabel>
          {hist ? <TrendChart data={hist.firm} height={196} /> : <Spinner label="Loading history…" />}
        </div>
        <div className="rounded-2xl border border-grey-200 bg-white p-5 shadow-card">
          <div className="mb-1 flex items-center justify-between">
            <SectionLabel>VaR backtest · daily P&L vs 1-day VaR ($m)</SectionLabel>
            {bt && <span className={`rounded-full px-2 py-0.5 text-[11px] font-600 ${bt.green_zone ? "bg-pos/10 text-pos" : "bg-breach/10 text-breach"}`}>{bt.exceptions} exceptions / {bt.observations} · {bt.green_zone ? "green zone" : "review"}</span>}
          </div>
          {bt ? <BacktestChart bt={bt} height={196} /> : <Spinner label="Running backtest…" />}
        </div>
      </div>

      <div><SectionLabel>Market-data feed health</SectionLabel>{feeds.length ? <FeedStrip feeds={feeds} /> : <Spinner label="Polling feeds…" />}</div>

      <div>
        <SectionLabel>Desk heatmap · tap a desk to explain</SectionLabel>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">{book.desks.map((d) => <HeatCell key={d.id} d={d} max={max} onClick={() => onPick(d.id)} />)}</div>
      </div>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <SectionLabel>Live AI investigation · firm book</SectionLabel>
          <button onClick={() => setRunKey((k) => k + 1)} disabled={!inv} className="rounded-lg border border-grey-200 bg-white px-3 py-1.5 text-xs font-600 text-tcs-800 hover:border-tcs-300 disabled:opacity-50">↻ Re-run agents</button>
        </div>
        {inv ? <AgentPipeline stages={inv.stages} summary={inv.summary} runKey={runKey} /> : <Spinner label="Dispatching agents…" />}
      </div>
    </div>
  );
}

export function Flash({ book, onPick }: { book: Book; onPick: (id: string) => void }) {
  return (
    <div className="space-y-4">
      <SectionLabel>Intraday flash · day-over-day moves</SectionLabel>
      <div className="overflow-hidden rounded-xl border border-grey-200 bg-white shadow-card">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-grey-200 bg-grey-50 text-left text-[11px] uppercase tracking-wide text-grey-400">
            <th className="px-4 py-3 font-500">Desk</th><th className="px-4 py-3 font-500">Session</th><th className="px-4 py-3 text-right font-500">Today ($m)</th><th className="px-4 py-3 text-right font-500">Δ DoD ($m)</th><th className="px-4 py-3 text-right font-500">Unexplained ($m)</th><th className="px-4 py-3 text-right font-500">VaR ($m)</th>
          </tr></thead>
          <tbody>{book.desks.map((d) => (
            <tr key={d.id} onClick={() => onPick(d.id)} className="cursor-pointer border-b border-grey-100 last:border-0 hover:bg-grey-50">
              <td className="px-4 py-3 font-500 text-ink">{d.name}<div className="text-[11px] font-400 text-grey-400">{d.dominant} led</div></td>
              <td className="px-4 py-2"><Sparkline d={d} /></td>
              <td className={`px-4 py-3 text-right font-mono ${pnlClass(d.total_pnl)}`}>{m(d.total_pnl)}</td>
              <td className={`px-4 py-3 text-right font-mono ${pnlClass(d.dod_delta)}`}>{m(d.dod_delta)}</td>
              <td className={`px-4 py-3 text-right font-mono ${pnlClass(d.unexplained)}`}>{m(d.unexplained)}</td>
              <td className={`px-4 py-3 text-right font-mono ${d.breach ? "font-600 text-breach" : "text-grey-600"}`}>{Math.round(d.var_utilisation * 100)}%</td>
            </tr>))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function Explain({ deskId, book, date }: { deskId?: string; book: Book; date?: string }) {
  const [sel, setSel] = useState(deskId ?? book.desks[0].id);
  const [data, setData] = useState<{ desk: Desk; stages: Stage[]; summary: Narration } | null>(null);
  const [positions, setPositions] = useState<Position[]>([]);
  const [factorLabels, setFactorLabels] = useState<string[]>(["Factor 1", "Factor 2"]);
  const [runKey, setRunKey] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => { if (deskId) setSel(deskId); }, [deskId]);
  useEffect(() => {
    setLoading(true);
    api.investigate(sel, date).then((r) => { setData({ desk: r.facts.desks[0], stages: r.stages, summary: r.summary }); setRunKey((k) => k + 1); setLoading(false); });
    api.positions(sel, date).then((r) => { setPositions(r.positions); setFactorLabels(r.factor_labels); });
  }, [sel, date]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">{book.desks.map((d) => (
        <button key={d.id} onClick={() => setSel(d.id)} className={`rounded-lg border px-3 py-1.5 text-sm transition ${sel === d.id ? "border-tcs-800 bg-tcs-800 text-white" : "border-grey-200 bg-white text-grey-600 hover:border-tcs-300"}`}>{d.name}</button>
      ))}</div>

      {loading || !data ? <Spinner label="Loading attribution…" /> : (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="space-y-5">
              <div className="rounded-xl border border-grey-200 bg-white p-5 shadow-card">
                <div className="mb-3 flex items-baseline justify-between"><h3 className="font-display text-sm font-600 text-ink">P&L attribution bridge ($m)</h3><span className={`font-mono text-lg font-600 ${pnlClass(data.desk.total_pnl)}`}>{m(data.desk.total_pnl)}</span></div>
                <WaterfallBridge attribution={data.desk.attribution} />
                <div className="mt-4 border-t border-grey-100 pt-4"><SectionLabel>Drivers · signed contribution ($m)</SectionLabel><DriverTornado attribution={data.desk.attribution} />
                  <p className="mt-2 text-[11px] leading-relaxed text-grey-400">Risk-factor basis: {Object.keys(data.desk.attribution).filter((k) => k !== "Residual").join(" · ")}. Sensitivities-based P&L (RTPL) {m(data.desk.rtpl)} + residual {m(data.desk.unexplained)} = full-revaluation P&L (HPL) {m(data.desk.total_pnl)}. Residual is HPL − RTPL, not a calibrated figure.</p>
                </div>
              </div>
              <div className="rounded-xl border border-grey-200 bg-white p-5 shadow-card">
                <SectionLabel>Intraday · {data.desk.name}</SectionLabel>
                <IntradayChart data={data.desk.intraday} height={140} />
                <div className="mt-4 border-t border-grey-100 pt-4"><VarGauge d={data.desk} /></div>
              </div>
            </div>
            <AgentPipeline stages={data.stages} summary={data.summary} runKey={runKey} />
          </div>

          <div>
            <SectionLabel>Position drill-down · {data.desk.name}</SectionLabel>
            <div className="overflow-hidden rounded-xl border border-grey-200 bg-white shadow-card">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-grey-200 bg-grey-50 text-left text-[11px] uppercase tracking-wide text-grey-400">
                  <th className="px-4 py-2.5 font-500">Book</th><th className="px-4 py-2.5 font-500">Instrument</th><th className="px-4 py-2.5 font-500">Driver</th><th className="px-4 py-2.5 text-right font-500">P&L ($m)</th><th className="px-4 py-2.5 text-right font-500">{factorLabels[0]}</th><th className="px-4 py-2.5 text-right font-500">{factorLabels[1]}</th><th className="px-4 py-2.5 text-right font-500">VaR ($m)</th>
                </tr></thead>
                <tbody>{positions.map((p) => (
                  <tr key={p.book} className="border-b border-grey-100 last:border-0 hover:bg-grey-50">
                    <td className="px-4 py-2.5 font-500 text-ink">{p.book}</td>
                    <td className="px-4 py-2.5 font-mono text-grey-600">{p.instrument}</td>
                    <td className="px-4 py-2.5 text-grey-600">{p.dominant}</td>
                    <td className={`px-4 py-2.5 text-right font-mono ${pnlClass(p.pnl)}`}>{m(p.pnl)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-grey-400">{p.s1.toFixed(1)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-grey-400">{p.s2.toFixed(1)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-grey-600">${p.var.toFixed(1)}m</td>
                  </tr>))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function Forensic({ book, date }: { book: Book; date?: string }) {
  const [data, setData] = useState<{ desk: Desk; anomaly: Desk["anomaly"]; stages: Stage[]; summary: Narration } | null>(null);
  const [runKey, setRunKey] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.forensic(undefined, date).then(async (r) => {
      const inv = await api.investigate(r.desk, date, "forensic");
      setData({ desk: r.facts.desks[0], anomaly: r.anomaly, stages: inv.stages, summary: inv.summary });
      setRunKey((k) => k + 1); setLoading(false);
    });
  }, [book.business_date, date]);

  if (loading || !data) return <Spinner label="Running root-cause analysis…" />;
  const a = data.anomaly;
  return (
    <div className="space-y-5">
      <SectionLabel>Root-cause forensic · largest unexplained bucket</SectionLabel>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <div className="rounded-xl border border-grey-200 bg-white p-5 shadow-card">
            <div className="flex items-center justify-between"><h3 className="font-display text-sm font-600 text-ink">{data.desk.name}</h3><span className={`font-mono text-lg font-600 ${pnlClass(data.desk.unexplained)}`}>{m(data.desk.unexplained)} unexplained</span></div>
            {a.active ? (<div className="mt-4 space-y-2.5">
              <Row k="Finding" v={(a.kind ?? "").replace("_", " ")} flag /><Row k="Instrument" v={a.instrument ?? ""} /><Row k="Detail" v={a.detail ?? ""} /><Row k="Data feed" v={a.feed ?? ""} mono /><Row k="P&L impact" v={m(a.impact ?? 0)} mono tone={pnlClass(a.impact ?? 0)} />
            </div>) : <p className="mt-4 text-sm text-grey-400">No active anomaly today; residual within normal range.</p>}
          </div>
          <div className="rounded-xl border border-grey-200 bg-white p-5 shadow-card"><SectionLabel>Intraday · {data.desk.name}</SectionLabel><IntradayChart data={data.desk.intraday} height={140} /></div>
        </div>
        <AgentPipeline stages={data.stages} summary={data.summary} runKey={runKey} />
      </div>
    </div>
  );
}

function Row({ k, v, mono, flag, tone }: { k: string; v: string; mono?: boolean; flag?: boolean; tone?: string }) {
  return <div className="flex items-start justify-between gap-4 border-b border-grey-100 pb-2 last:border-0"><span className="text-xs uppercase tracking-wide text-grey-400">{k}</span><span className={`text-right text-sm ${mono ? "font-mono" : ""} ${tone ?? "text-ink"} ${flag ? "rounded bg-breach/10 px-2 py-0.5 font-600 capitalize text-breach" : ""}`}>{v}</span></div>;
}

export function Stress({ date }: { date?: string }) {
  const [st, setSt] = useState<StressResp | null>(null);
  useEffect(() => { api.stress(date).then(setSt); }, [date]);
  if (!st) return <Spinner label="Running scenario shocks…" />;
  const desks = st.scenarios[0].impacts.map((i) => i.desk);
  const minImpact = Math.min(...st.scenarios.flatMap((s) => s.impacts.map((i) => i.impact)));
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <SectionLabel>Stress & scenario · firm-wide shocks</SectionLabel>
        <span className="rounded-full bg-neg/10 px-3 py-1 text-xs font-600 text-neg">Worst: {st.worst} · {m(st.worst_total)}</span>
      </div>
      <div className="overflow-hidden rounded-xl border border-grey-200 bg-white shadow-card">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-grey-200 bg-grey-50 text-left text-[11px] uppercase tracking-wide text-grey-400">
            <th className="px-4 py-3 font-500">Scenario</th>{desks.map((d) => <th key={d} className="px-3 py-3 text-right font-500">{d}</th>)}<th className="px-4 py-3 text-right font-500">Firm total</th>
          </tr></thead>
          <tbody>{st.scenarios.map((s) => (
            <tr key={s.id} className={`border-b border-grey-100 last:border-0 ${s.name === st.worst ? "bg-neg/[0.03]" : ""}`}>
              <td className="px-4 py-3 font-500 text-ink">{s.name}</td>
              {s.impacts.map((i) => { const a = Math.min(Math.abs(i.impact) / Math.abs(minImpact), 1); return (
                <td key={i.desk} className="px-3 py-3 text-right font-mono" style={{ background: `rgba(194,69,59,${a * 0.28})` }}>{m(i.impact)}</td>
              ); })}
              <td className={`px-4 py-3 text-right font-mono font-600 ${pnlClass(s.total)}`}>{m(s.total)}</td>
            </tr>))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-grey-400">Shocks applied to engine factor exposures. Impacts are deterministic and reconcile to the scenario total.</p>
    </div>
  );
}

export function Agent() {
  const [turns, setTurns] = useState<{ q: string; stages: Stage[]; summary: Narration; key: number }[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [listening, setListening] = useState(false);
  const [speakOn, setSpeakOn] = useState(true);
  const recRef = useRef<any>(null);
  const end = useRef<HTMLDivElement>(null);
  const suggestions = ["Firm-wide morning summary", "Which desks breached VaR?", "Are any feeds degraded?", "What's the worst stress scenario?"];

  const SR: any = typeof window !== "undefined" ? ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition) : null;
  const voiceSupported = !!SR && typeof window !== "undefined" && "speechSynthesis" in window;

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [turns, pending]);

  const speak = (text: string) => {
    if (!speakOn || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.02; u.pitch = 1;
    window.speechSynthesis.speak(u);
  };

  const ask = async (text: string) => {
    if (!text.trim() || pending) return;
    setQ(""); setPending(text);
    try {
      const r = await api.agent(text);
      setTurns((t) => [...t, { q: text, stages: r.stages, summary: r.narration, key: Date.now() }]);
      speak(r.narration.narrative);
    } finally { setPending(null); }
  };

  const startListening = () => {
    if (!SR) return;
    if (listening) { recRef.current?.stop(); return; }
    const rec = new SR();
    rec.lang = "en-GB"; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = (e: any) => { const t = e.results[0][0].transcript; setQ(t); ask(t); };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec; setListening(true); rec.start();
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-150px)] max-w-3xl flex-col">
      <div className="mb-2 flex items-center justify-between">
        <SectionLabel>Gemini agent · ask the portfolio</SectionLabel>
        {voiceSupported && (
          <button onClick={() => { setSpeakOn((v) => !v); if (speakOn) window.speechSynthesis.cancel(); }}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-600 ${speakOn ? "border-tcs-300 bg-tcs-600/5 text-tcs-700" : "border-grey-200 text-grey-400"}`}>
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none"><path d="M11 5 6 9H3v6h3l5 4zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            {speakOn ? "Voice answers on" : "Voice answers off"}
          </button>
        )}
      </div>
      <div className="thin flex-1 space-y-5 overflow-y-auto pr-1">
        {turns.length === 0 && !pending && (
          <div className="space-y-3 py-10 text-center">
            <p className="text-sm text-grey-400">Ask the portfolio — by voice or text. Each question dispatches the agent pipeline; every figure traces to the engine.</p>
            <div className="flex flex-wrap justify-center gap-2">{suggestions.map((s) => <button key={s} onClick={() => ask(s)} className="rounded-full border border-grey-200 px-3 py-1.5 text-xs text-grey-600 hover:border-tcs-300 hover:text-tcs-800">{s}</button>)}</div>
            {voiceSupported && <p className="text-[11px] text-grey-400">🎤 Tap the mic and ask aloud — e.g. “Why did FX Options lose money in London?”</p>}
          </div>
        )}
        {turns.map((t) => (
          <div key={t.key} className="space-y-2"><div className="flex justify-end"><div className="rounded-2xl bg-tcs-800 px-4 py-2.5 text-[15px] text-white">{t.q}</div></div><AgentPipeline stages={t.stages} summary={t.summary} runKey={t.key} /></div>
        ))}
        {pending && (<div className="space-y-2"><div className="flex justify-end"><div className="rounded-2xl bg-tcs-800 px-4 py-2.5 text-[15px] text-white">{pending}</div></div><Spinner label="Dispatching agents…" /></div>)}
        <div ref={end} />
      </div>
      <div className="mt-3 flex gap-2">
        {voiceSupported && (
          <button onClick={startListening} title="Ask by voice"
            className={`grid w-12 shrink-0 place-items-center rounded-xl border transition ${listening ? "animate-pulse border-neg bg-neg/10 text-neg" : "border-grey-200 bg-white text-tcs-700 hover:border-tcs-300"}`}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" stroke="currentColor" strokeWidth="2" /><path d="M19 10a7 7 0 0 1-14 0M12 17v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </button>
        )}
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ask(q)} placeholder={listening ? "Listening…" : "Why did FX Options move today?"} className="flex-1 rounded-xl border border-grey-200 bg-white px-4 py-3 text-sm outline-none focus:border-tcs-600 focus:ring-2 focus:ring-tcs-600/20" />
        <button onClick={() => ask(q)} disabled={!!pending} className="rounded-xl bg-tcs-800 px-5 text-sm font-600 text-white hover:bg-tcs-700 disabled:opacity-50">Ask</button>
      </div>
    </div>
  );
}

export function Export({ book, date }: { book: Book; date?: string }) {
  const [exp, setExp] = useState<any>(null);
  useEffect(() => { api.export(date).then(setExp); }, [book.business_date, date]);
  if (!exp) return <Spinner label="Building FRTB-aligned template…" />;
  return (
    <div className="space-y-4">
      <SectionLabel>Audit & compliance · FRTB-aligned export</SectionLabel>
      <div className="rounded-xl border border-tcs-300/50 bg-tcs-800/5 p-4 text-xs text-tcs-800">{exp.disclaimer}</div>
      <div className="overflow-hidden rounded-xl border border-grey-200 bg-white shadow-card">
        <div className="flex items-center justify-between border-b border-grey-200 bg-grey-50 px-4 py-3"><span className="font-display text-sm font-600 text-ink">{exp.template}</span><span className="text-xs text-grey-400">{exp.business_date}</span></div>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-grey-200 text-left text-[11px] uppercase tracking-wide text-grey-400"><th className="px-4 py-2.5 font-500">Desk</th><th className="px-4 py-2.5 text-right font-500">P&L ($m)</th><th className="px-4 py-2.5 text-right font-500">Unexplained ($m)</th><th className="px-4 py-2.5 text-right font-500">VaR used ($m)</th><th className="px-4 py-2.5 text-right font-500">Limit ($m)</th><th className="px-4 py-2.5 text-center font-500">PLA status</th></tr></thead>
          <tbody>{exp.rows.map((r: any) => (
            <tr key={r.desk} className="border-b border-grey-100 last:border-0">
              <td className="px-4 py-2.5 font-500 text-ink">{r.desk}</td>
              <td className={`px-4 py-2.5 text-right font-mono ${pnlClass(r.total_pnl)}`}>{m(r.total_pnl)}</td>
              <td className={`px-4 py-2.5 text-right font-mono ${pnlClass(r.unexplained)}`}>{m(r.unexplained)}</td>
              <td className="px-4 py-2.5 text-right font-mono text-grey-600">${r.var_used.toFixed(1)}m</td>
              <td className="px-4 py-2.5 text-right font-mono text-grey-400">${r.var_limit.toFixed(1)}m</td>
              <td className="px-4 py-2.5 text-center"><span className={`rounded-full px-2 py-0.5 text-[11px] font-600 ${r.breach ? "bg-breach/10 text-breach" : "bg-pos/10 text-pos"}`}>{r.breach ? "Breach" : "Pass"}</span></td>
            </tr>))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
