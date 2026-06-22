import { useState, useEffect } from "react";
import { api, type LineageRow, type IntegrationRun } from "./api";
import { Spinner } from "./ui";

const Tick = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none"><path d="M20 6 9 17l-5-5" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

/* ── Lineage as an interactive provenance trace (the right grammar for lineage) ── */
export function LineageTrace({ rows }: { rows: LineageRow[] }) {
  const [sel, setSel] = useState(0);
  const r = rows[sel];
  const Stage = ({ kind, title, sub, mono }: { kind: string; title: string; sub?: string; mono?: boolean }) => (
    <div className="min-w-0 flex-1 rounded-xl border border-grey-200 bg-white p-3 shadow-card">
      <div className="text-[10px] font-600 uppercase tracking-wide text-grey-400">{kind}</div>
      <div className={`mt-0.5 truncate text-[13px] font-600 text-ink ${mono ? "font-mono text-[12px]" : ""}`} title={title}>{title}</div>
      {sub && <div className="mt-0.5 truncate text-[11px] text-grey-400" title={sub}>{sub}</div>}
    </div>
  );
  const Arrow = () => <div className="shrink-0 px-1 text-grey-300"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></div>;

  return (
    <div className="grid gap-4 lg:grid-cols-[230px_1fr]">
      <div className="rounded-xl border border-grey-200 bg-white p-2 shadow-card">
        <div className="px-2 py-1 text-[10px] font-600 uppercase tracking-wide text-grey-400">Reported figures</div>
        <div className="thin max-h-[320px] space-y-0.5 overflow-y-auto">
          {rows.map((row, i) => (
            <button key={i} onClick={() => setSel(i)} className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition ${sel === i ? "bg-tcs-800 font-600 text-white" : "text-grey-600 hover:bg-grey-100"}`}>
              <span className="truncate">{row.label}</span>
              <span className={`shrink-0 font-mono text-[11px] ${sel === i ? "text-grey-200" : "text-grey-400"}`}>${Math.abs(row.value).toFixed(1)}m</span>
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-grey-200 bg-grey-50 p-4">
        <div className="flex items-center gap-1">
          <Stage kind="Source system" title={r.source} />
          <Arrow />
          <Stage kind="Engine field" title={r.engine_field} mono />
          <Arrow />
          <Stage kind="Reported figure" title={`${r.label}`} sub={`$${Math.abs(r.value).toFixed(1)}m`} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-grey-200 pt-3 text-[12px]">
          <span className="inline-flex items-center gap-1 rounded-full bg-seal/10 px-2 py-0.5 font-600 text-seal"><Tick /> validated against engine</span>
          <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] text-grey-500">as-of {r.as_of}</span>
          <span className="ml-auto text-[11px] text-grey-400">Deterministic provenance · no value enters that the engine did not produce</span>
        </div>
      </div>
    </div>
  );
}

/* ── Attribution as a signed driver tornado (fits signed, additive contributions) ── */
export function DriverTornado({ attribution }: { attribution: Record<string, number> }) {
  const items = Object.entries(attribution).map(([name, value]) => ({ name, value }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const maxPos = Math.max(0, ...items.map((i) => i.value));
  const maxNeg = Math.max(0, ...items.map((i) => -i.value));
  const range = (maxPos + maxNeg) || 1;
  const W = 460, rowH = 30, padTop = 8, labelW = 118;
  const plotX0 = labelW + 50, plotX1 = W - 52, plotW = plotX1 - plotX0;
  const axisX = plotX0 + (maxNeg / range) * plotW;
  const scale = plotW / range;
  const H = padTop * 2 + items.length * rowH;
  const color = (n: string, v: number) => (n === "Residual" ? "#D98A1F" : v >= 0 ? "#0E8F6E" : "#C2453B");
  const fmt = (v: number) => { const x = Math.abs(v) < 0.05 ? 0 : v; return (x > 0 ? "+" : "") + x.toFixed(1); };
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="P&L attribution drivers">
        <line x1={axisX} y1={padTop} x2={axisX} y2={H - padTop} stroke="#CBD5E1" strokeWidth="1" />
        {items.map((it, i) => {
          const y = padTop + i * rowH + rowH / 2;
          const w = Math.abs(it.value) * scale;
          const neg = it.value < 0;
          const bx = neg ? axisX - w : axisX;
          const label = it.name === "Residual" ? "Residual (unexpl.)" : it.name;
          const tipX = neg ? bx : bx + w;
          return (
            <g key={it.name}>
              <text x={labelW} y={y} textAnchor="end" dominantBaseline="middle" fontSize="12" fontWeight="600" fill="#1B365D">{label}</text>
              <rect x={bx} y={y - 9} width={Math.max(w, 1.5)} height={18} rx={3} fill={color(it.name, it.value)} fillOpacity={0.9} />
              <text x={neg ? tipX - 6 : tipX + 6} y={y} textAnchor={neg ? "end" : "start"} dominantBaseline="middle" fontSize="11" fontFamily="'Roboto Mono', monospace" fill="#4A5568">{fmt(it.value)}</text>
            </g>
          );
        })}
      </svg>
      <p className="mt-1 text-center text-[11px] text-grey-400">Signed contribution by driver ($m) · green + / red − · unexplained residual in amber</p>
    </div>
  );
}

/* ── Integration pull→compute→publish as a hub Sankey (real conserved flow) ── */
function ribbon(x0: number, y0t: number, y0b: number, x1: number, y1t: number, y1b: number) {
  const mx = (x0 + x1) / 2;
  return `M${x0},${y0t} C${mx},${y0t} ${mx},${y1t} ${x1},${y1t} L${x1},${y1b} C${mx},${y1b} ${mx},${y0b} ${x0},${y0b} Z`;
}
const SRC_C = "#004B87", ENG_C = "#0F2440";

export function IntegrationSankey({ date }: { date?: string }) {
  const [run, setRun] = useState<IntegrationRun | null>(null);
  useEffect(() => { api.integrationRun(undefined, date).then(setRun); }, [date]);
  if (!run) return <Spinner label="Mapping data flow…" />;

  const pulls = run.pulls.map((p) => ({ name: p.name, v: Math.max(p.records, 1) }));
  const totalIn = pulls.reduce((s, p) => s + p.v, 0);
  const totalOut = run.publishes.reduce((s, p) => s + Math.max(p.records, 1), 0);

  // Ingestion: convergent flow on ONE shared records scale (genuinely conserved).
  const W = 470, pad = 16, leftX = 150, engX = 430, engW = 14, nodeW = 11, gap = 10;
  const H = Math.max(300, pulls.length * 54), innerH = H - pad * 2;
  const scale = (innerH - (pulls.length - 1) * gap) / totalIn;
  const engH = totalIn * scale, engY = pad + (innerH - engH) / 2;
  let ly = pad, le = engY;
  const nodes = pulls.map((p) => { const h = p.v * scale; const n = { ...p, y0: ly, y1: ly + h, e0: le, e1: le + h }; ly += h + gap; le += h; return n; });
  const rows = (n: number) => `${n} ${n === 1 ? "row" : "rows"}`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-grey-200 bg-grey-50 px-4 py-2.5 text-[13px]">
        <span className="font-mono font-600 text-tcs-800">{totalIn.toLocaleString()}</span><span className="text-grey-500">records ingested</span>
        <span className="text-grey-300">→</span><span className="text-grey-500">revalued &amp; validated</span>
        <span className="text-grey-300">→</span><span className="font-mono font-600 text-seal">{totalOut}</span><span className="text-grey-500">governed writes to {run.publishes.length} consumers</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="rounded-2xl border border-grey-200 bg-white p-4 shadow-card">
          <div className="mb-1 flex items-baseline justify-between">
            <span className="text-[11px] font-600 uppercase tracking-wide text-grey-400">Ingestion · records revalued</span>
            <span className="font-mono text-[12px] font-600 text-tcs-800">{totalIn.toLocaleString()} rec</span>
          </div>
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Ingestion flow">
            {nodes.map((n, i) => <path key={`r${i}`} d={ribbon(leftX + nodeW, n.y0, n.y1, engX, n.e0, n.e1)} fill={SRC_C} fillOpacity={0.18} />)}
            <rect x={engX} y={engY} width={engW} height={engH} rx={3} fill={ENG_C} />
            <text x={engX + engW / 2} y={engY - 6} textAnchor="middle" fontSize="10" fontWeight="700" fill="#0F2440">P&L Explain</text>
            {nodes.map((n, i) => (
              <g key={`n${i}`}>
                <rect x={leftX} y={n.y0} width={nodeW} height={Math.max(2, n.y1 - n.y0)} rx={2.5} fill={SRC_C} />
                <text x={leftX - 8} y={(n.y0 + n.y1) / 2 - 4} textAnchor="end" dominantBaseline="middle" fontSize="11" fontWeight="600" fill="#1B365D">{n.name}</text>
                <text x={leftX - 8} y={(n.y0 + n.y1) / 2 + 8} textAnchor="end" dominantBaseline="middle" fontSize="9.5" fontFamily="'Roboto Mono', monospace" fill="#94A3B8">{n.v.toLocaleString()} rec</text>
              </g>
            ))}
          </svg>
          <p className="mt-1 text-center text-[11px] text-grey-400">Sources → engine · one shared scale · ribbon width ∝ records (conserved)</p>
        </div>

        <div className="rounded-2xl border border-grey-200 bg-white p-4 shadow-card">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="text-[11px] font-600 uppercase tracking-wide text-grey-400">Publication · governed writes</span>
            <span className="font-mono text-[12px] font-600 text-seal">{totalOut} rows</span>
          </div>
          <div className="space-y-1.5">
            {run.publishes.map((p, i) => (
              <div key={i} className="flex items-center gap-2 rounded-lg border border-grey-100 bg-grey-50 px-2.5 py-1.5">
                <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-seal/10 text-seal"><Tick /></span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12.5px] font-600 text-ink">{p.name}</div>
                  <div className="truncate text-[10.5px] text-grey-400">{p.transport} · {rows(p.records)}</div>
                </div>
                <span className="shrink-0 font-mono text-[10px] text-grey-400">{p.latency_ms}ms</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-center text-[11px] text-grey-400">One contract message per consumer · ack-confirmed</p>
        </div>
      </div>
    </div>
  );
}
