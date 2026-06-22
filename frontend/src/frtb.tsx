import { useEffect, useState } from "react";
import { ScatterChart, Scatter, XAxis, YAxis, ZAxis, Tooltip, ResponsiveContainer, ReferenceLine, ReferenceArea, Cell } from "recharts";
import { api, type FrtbPla as Pla } from "./api";
import { Spinner, SectionLabel } from "./ui";

const zoneColor: Record<string, string> = { green: "#0E8F6E", amber: "#D98A1F", red: "#C2453B" };
const zoneBg: Record<string, string> = { green: "bg-pos/10 text-pos", amber: "bg-breach/10 text-breach", red: "bg-neg/10 text-neg" };

export function FrtbPla({ date }: { date?: string }) {
  const [pla, setPla] = useState<Pla | null>(null);
  const [days, setDays] = useState(250);
  useEffect(() => { setPla(null); api.frtbPla(date, days).then(setPla); }, [date, days]);
  if (!pla) return <Spinner label="Running FRTB PLA test…" />;

  const points = pla.rows.map((r) => ({ x: r.spearman, y: r.ks, z: 1, desk: r.desk, zone: r.zone }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-tcs-300/40 bg-tcs-800/5 p-3 text-xs text-tcs-800">
        <span><span className="font-600">FRTB (Fundamental Review of the Trading Book) — P&L Attribution (PLA) test, Basel d457.</span> Compares Hypothetical P&L (HPL, full revaluation) with Risk-Theoretical P&L (RTPL, from sensitivities) over {pla.observations} observations. Spearman correlation and the Kolmogorov–Smirnov statistic assign each desk to a green / amber / red zone — driving IMA eligibility and capital treatment.</span>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="text-[11px] text-grey-500">Lookback:</span>
          {[120, 250, 500].map((d) => (
            <button key={d} onClick={() => setDays(d)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-600 transition ${days === d ? "bg-tcs-800 text-white" : "bg-white text-grey-600 hover:bg-grey-100 border border-grey-200"}`}>{d}d</button>
          ))}
        </div>
      </div>

      {/* zone summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-grey-200 bg-white p-4 shadow-card">
          <div className="text-[11px] uppercase tracking-wide text-grey-400">Firm zone</div>
          <div className="mt-1 flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: zoneColor[pla.firm_zone] }} /><span className="font-display text-2xl font-700 capitalize text-ink">{pla.firm_zone}</span></div>
        </div>
        <div className="rounded-xl border border-grey-200 bg-white p-4 shadow-card">
          <div className="text-[11px] uppercase tracking-wide text-grey-400">Desk zones</div>
          <div className="mt-2 flex items-center gap-3 text-sm font-600">
            <span className="text-pos">{pla.counts.green} green</span><span className="text-breach">{pla.counts.amber} amber</span><span className="text-neg">{pla.counts.red} red</span>
          </div>
        </div>
        <div className="rounded-xl border border-grey-200 bg-white p-4 shadow-card">
          <div className="text-[11px] uppercase tracking-wide text-grey-400">Capital add-on ($m)</div>
          <div className="mt-1 font-mono text-2xl font-600 text-neg">+${pla.total_capital_addon_m}m</div>
        </div>
        <div className="rounded-xl border border-grey-200 bg-white p-4 shadow-card">
          <div className="text-[11px] uppercase tracking-wide text-grey-400">Observations</div>
          <div className="mt-1 font-mono text-2xl font-600 text-ink">{pla.observations}</div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* scatter */}
        <div className="rounded-xl border border-grey-200 bg-white p-5 shadow-card">
          <SectionLabel>PLA zones · Spearman vs KS</SectionLabel>
          <ResponsiveContainer width="100%" height={300}>
            <ScatterChart margin={{ top: 10, right: 12, left: 0, bottom: 16 }}>
              {/* zone shading */}
              <ReferenceArea x1={0.8} x2={1.0} y1={0} y2={0.09} fill="#0E8F6E" fillOpacity={0.06} />
              <ReferenceArea x1={0} x2={0.7} y1={0.12} y2={0.3} fill="#C2453B" fillOpacity={0.06} />
              <XAxis type="number" dataKey="x" name="Spearman" domain={[0.5, 1]} tick={{ fontSize: 10, fill: "#94A3B8" }} tickLine={false} label={{ value: "Spearman correlation", position: "insideBottom", offset: -8, fontSize: 11, fill: "#4A5568" }} />
              <YAxis type="number" dataKey="y" name="KS" domain={[0, 0.3]} tick={{ fontSize: 10, fill: "#94A3B8" }} tickLine={false} label={{ value: "KS statistic", angle: -90, position: "insideLeft", offset: 14, fontSize: 11, fill: "#4A5568" }} />
              <ZAxis dataKey="z" range={[120, 120]} />
              <ReferenceLine x={0.8} stroke="#0E8F6E" strokeDasharray="3 3" />
              <ReferenceLine x={0.7} stroke="#C2453B" strokeDasharray="3 3" />
              <ReferenceLine y={0.09} stroke="#0E8F6E" strokeDasharray="3 3" />
              <ReferenceLine y={0.12} stroke="#C2453B" strokeDasharray="3 3" />
              <Tooltip cursor={{ strokeDasharray: "3 3" }} contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }}
                formatter={(v: number, n) => [v, n]} labelFormatter={() => ""} />
              <Scatter data={points}>
                {points.map((p, i) => <Cell key={i} fill={zoneColor[p.zone]} />)}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
          <div className="mt-1 flex justify-center gap-4 text-[11px] text-grey-400">
            <span>green: ρ≥0.80 &amp; KS≤0.09</span><span>red: ρ&lt;0.70 or KS&gt;0.12</span>
          </div>
        </div>

        {/* table */}
        <div className="overflow-hidden rounded-xl border border-grey-200 bg-white shadow-card">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-grey-200 bg-grey-50 text-left text-[11px] uppercase tracking-wide text-grey-400">
              <th className="px-4 py-3 font-500">Desk</th><th className="px-3 py-3 text-right font-500">Spearman</th><th className="px-3 py-3 text-right font-500">KS</th><th className="px-3 py-3 text-center font-500">Zone</th><th className="px-3 py-3 text-right font-500">Add-on ($m)</th>
            </tr></thead>
            <tbody>{pla.rows.map((r) => (
              <tr key={r.id} className="border-b border-grey-100 last:border-0">
                <td className="px-4 py-3 font-500 text-ink">{r.desk}<div className="text-[11px] font-400 text-grey-400">{r.treatment}</div></td>
                <td className={`px-3 py-3 text-right font-mono ${r.spearman >= 0.8 ? "text-pos" : r.spearman >= 0.7 ? "text-breach" : "text-neg"}`}>{r.spearman.toFixed(3)}</td>
                <td className={`px-3 py-3 text-right font-mono ${r.ks <= 0.09 ? "text-pos" : r.ks <= 0.12 ? "text-breach" : "text-neg"}`}>{r.ks.toFixed(3)}</td>
                <td className="px-3 py-3 text-center"><span className={`rounded-full px-2 py-0.5 text-[11px] font-700 uppercase ${zoneBg[r.zone]}`}>{r.zone}</span></td>
                <td className="px-3 py-3 text-right font-mono text-grey-600">{r.capital_addon_m ? `+$${r.capital_addon_m}m` : "—"}</td>
              </tr>))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
