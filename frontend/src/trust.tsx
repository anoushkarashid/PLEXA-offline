import { useEffect, useState } from "react";
import { api, type LineageRow, type ValidateDetailed, type Observability, m, pnlClass } from "./api";
import { Spinner, SectionLabel, StatTile } from "./ui";
import { LineageTrace } from "./viz";

function BriefCard({ date }: { date?: string }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const res = await fetch(api.briefUrl(date));
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `CRO-Brief-${date ?? "today"}.pdf`;
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
    } finally { setBusy(false); }
  };
  return (
    <div className="rounded-2xl border border-tcs-800/20 bg-gradient-to-br from-tcs-900 to-tcs-800 p-5 text-white shadow-card">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-base font-700">One-click CRO brief</h3>
          <p className="mt-1 max-w-md text-sm text-grey-200">A board-ready PDF assembled from today's grounded output — firm P&L, breaches, the validated executive summary, desk table and stress headline. Every figure traces to the engine.</p>
        </div>
        <button onClick={download} disabled={busy} className="shrink-0 rounded-lg bg-white px-4 py-2.5 text-sm font-700 text-tcs-800 hover:bg-grey-100 disabled:opacity-60">
          {busy ? "Generating…" : "⤓ Generate brief (PDF)"}
        </button>
      </div>
    </div>
  );
}

function Lineage({ date }: { date?: string }) {
  const [rows, setRows] = useState<LineageRow[] | null>(null);
  useEffect(() => { api.lineage(date).then((r) => setRows(r.rows)); }, [date]);
  if (!rows) return <Spinner label="Tracing lineage…" />;
  return (
    <div className="space-y-4">
      <LineageTrace rows={rows} />
      <div className="overflow-hidden rounded-xl border border-grey-200 bg-white shadow-card">
      <table className="w-full text-sm">
        <thead><tr className="border-b border-grey-200 bg-grey-50 text-left text-[11px] uppercase tracking-wide text-grey-400">
          <th className="px-4 py-3 font-500">Figure</th><th className="px-4 py-3 text-right font-500">Value</th><th className="px-4 py-3 font-500">Engine field</th><th className="px-4 py-3 font-500">Source lineage</th><th className="px-4 py-3 font-500">As-of</th><th className="px-4 py-3 text-center font-500">Validated</th>
        </tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={i} className="border-b border-grey-100 last:border-0 hover:bg-grey-50">
            <td className="px-4 py-2.5 font-500 text-ink">{r.label}</td>
            <td className={`px-4 py-2.5 text-right font-mono ${pnlClass(r.value)}`}>{m(r.value)}</td>
            <td className="px-4 py-2.5 font-mono text-[12px] text-tcs-700">{r.engine_field}</td>
            <td className="px-4 py-2.5 text-[12px] text-grey-600">{r.source}</td>
            <td className="px-4 py-2.5 font-mono text-[11px] text-grey-400">{r.as_of}</td>
            <td className="px-4 py-2.5 text-center"><span className="inline-flex items-center gap-1 rounded-full bg-seal/10 px-2 py-0.5 text-[10px] font-700 text-seal"><svg width="9" height="9" viewBox="0 0 24 24" fill="none"><path d="M20 6 9 17l-5-5" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg>traced</span></td>
          </tr>))}
        </tbody>
      </table>
    </div>
    </div>
  );
}

function GateTester({ date }: { date?: string }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<ValidateDetailed | null>(null);
  const [busy, setBusy] = useState(false);
  const [grounded, setGrounded] = useState<string>("");

  useEffect(() => {
    api.investigate(undefined, date).then((r) => {
      const n = r.summary.narrative;
      setGrounded(n);
      setText(n);
    });
  }, [date]);

  const run = async (t: string) => {
    setText(t); setBusy(true);
    try { setResult(await api.validateText(t, date)); } finally { setBusy(false); }
  };
  const tamper = () => {
    // swap the first $X.Xm figure for a fabricated one
    const t = grounded.replace(/[+\-−]?\$?\d[\d,]*\.?\d*m/, "$999.9m");
    run(t);
  };

  return (
    <div className="rounded-2xl border border-grey-200 bg-white p-5 shadow-card">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <SectionLabel>Test the validation gate</SectionLabel>
        <div className="flex gap-2">
          <button onClick={() => run(grounded)} className="rounded-lg border border-grey-200 px-3 py-1.5 text-xs font-600 text-grey-600 hover:border-tcs-300">Grounded sample</button>
          <button onClick={tamper} className="rounded-lg border border-neg/30 bg-neg/5 px-3 py-1.5 text-xs font-600 text-neg hover:bg-neg/10">Inject a fake number</button>
        </div>
      </div>
      <p className="mb-2 text-xs text-grey-400">Type any narrative — or tamper with the grounded one — and the gate checks every number against the engine. Nothing ungrounded gets through.</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3}
        className="w-full rounded-lg border border-grey-200 p-3 text-sm outline-none focus:border-tcs-600 focus:ring-2 focus:ring-tcs-600/20" />
      <div className="mt-2 flex items-center gap-3">
        <button onClick={() => run(text)} disabled={busy} className="rounded-lg bg-tcs-800 px-4 py-1.5 text-xs font-600 text-white hover:bg-tcs-700 disabled:opacity-50">{busy ? "Validating…" : "Run validation"}</button>
        {result && <span className={`text-xs font-600 ${result.ok ? "text-seal" : "text-neg"}`}>{result.ok ? "All figures grounded" : `${result.blocked.length} ungrounded figure(s) blocked`}</span>}
      </div>
      {result && (
        <div className="mt-3 flex flex-wrap gap-2">
          {result.checked.map((c, i) => (
            <span key={i} className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[12px] ${c.grounded ? "border-seal/30 bg-seal/5 text-seal" : "border-neg/40 bg-neg/5 text-neg"}`}>
              {c.grounded
                ? <svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path d="M20 6 9 17l-5-5" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                : <span className="font-700">✕</span>}
              {c.value}
              {c.grounded && c.field && <span className="text-[10px] text-tcs-600">→ {c.field}</span>}
              {!c.grounded && <span className="text-[10px]">rejected</span>}
            </span>
          ))}
          {result.checked.length === 0 && <span className="text-xs text-grey-400">No numbers in the text.</span>}
        </div>
      )}
    </div>
  );
}

export function Trust({ date }: { date?: string }) {
  const [obs, setObs] = useState<Observability | null>(null);
  useEffect(() => { api.observability(date).then(setObs); }, [date]);
  const groundingRate = obs ? (1 - obs.ungrounded_blocked / Math.max(obs.figures_validated, 1)) * 100 : 0;

  return (
    <div className="space-y-5">
      <BriefCard date={date} />

      <div className="rounded-2xl border border-grey-200 bg-white p-5 shadow-card">
        <SectionLabel>Data lineage · trace any reported figure back to its engine field and source</SectionLabel>
        <p className="mb-3 -mt-1 text-[12px] text-grey-400">Select a figure to follow its provenance chain. Every number on every screen resolves to a value the engine produced — nothing is model-authored.</p>
        <Lineage date={date} />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Grounding rate" value={obs ? `${groundingRate.toFixed(2)}%` : "—"} sub="figures traced to engine" tone="pos" />
        <StatTile label="Figures validated" value={obs ? obs.figures_validated.toLocaleString() : "—"} sub="today" />
        <StatTile label="Ungrounded blocked" value={obs ? obs.ungrounded_blocked.toLocaleString() : "—"} sub="never reached screen" tone="neg" />
        <StatTile label="Cache hit" value={obs ? `${Math.round(obs.cache_hit_rate * 100)}%` : "—"} sub="AlloyDB semantic cache" />
      </div>

      <GateTester date={date} />
    </div>
  );
}
