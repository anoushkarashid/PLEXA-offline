import { useEffect, useRef, useState } from "react";
import { api, type Action, type Alert, type ExecResult } from "./api";
import { Spinner, SectionLabel } from "./ui";

const sev = (s: string) =>
  s === "high" ? "bg-neg/10 text-neg border-neg/30"
    : s === "medium" ? "bg-breach/10 text-breach border-breach/30"
      : "bg-tcs-600/10 text-tcs-700 border-tcs-300/40";
const dot = (s: string) => (s === "high" ? "bg-neg" : s === "medium" ? "bg-breach" : "bg-tcs-600");

function AlertFeed({ alerts, onAct }: { alerts: Alert[]; onAct: (id: string) => void }) {
  return (
    <div className="rounded-2xl border border-grey-200 bg-white p-4 shadow-card">
      <div className="mb-3 flex items-center gap-2">
        <span className="relative flex h-2 w-2"><span className="absolute h-2 w-2 animate-ping rounded-full bg-neg/60" /><span className="h-2 w-2 rounded-full bg-neg" /></span>
        <h3 className="font-display text-sm font-600 text-ink">Live alert feed</h3>
        <span className="ml-auto font-mono text-[11px] text-grey-400">{alerts.length} active</span>
      </div>
      <div className="thin max-h-[420px] space-y-2 overflow-y-auto">
        {alerts.map((a) => (
          <div key={a.id} className="rounded-xl border border-grey-100 bg-grey-50 p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-[13px] font-600 text-ink"><span className={`h-1.5 w-1.5 rounded-full ${dot(a.severity)}`} />{a.title}</span>
              <span className="font-mono text-[10px] text-grey-400">{a.ts}</span>
            </div>
            <div className="mt-0.5 text-[12px] text-grey-600">{a.detail}</div>
            <div className="mt-1.5 flex items-center justify-between">
              <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-600 text-grey-600">{a.desk}</span>
              {a.suggested_action && <button onClick={() => onAct(a.suggested_action!)} className="text-[11px] font-600 text-tcs-600 hover:underline">→ resolve via agent</button>}
            </div>
          </div>
        ))}
        {alerts.length === 0 && <div className="py-6 text-center text-sm text-grey-400">No active alerts.</div>}
      </div>
    </div>
  );
}

type CardState = "proposed" | "executing" | "executed" | "declined";

function ActionCard({ action, highlight, onDone }: { action: Action; highlight: boolean; onDone: () => void }) {
  const [state, setState] = useState<CardState>("proposed");
  const [showPayload, setShowPayload] = useState(false);
  const [result, setResult] = useState<ExecResult | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => { if (highlight) { ref.current?.scrollIntoView({ behavior: "smooth", block: "center" }); setShowPayload(true); } }, [highlight]);

  const approve = async () => {
    setState("executing");
    const r = await api.executeAction(action.id).catch(() => null);
    if (r && r.ok) { setResult(r); setState("executed"); } else { setState("proposed"); }
    onDone();
  };

  return (
    <div ref={ref} className={`rounded-2xl border bg-white p-4 shadow-card transition ${highlight ? "border-tcs-500 ring-2 ring-tcs-500/30" : state === "executed" ? "border-seal/40" : state === "declined" ? "border-grey-200 opacity-60" : "border-grey-200"}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-700 uppercase ${sev(action.severity)}`}>{action.severity}</span>
            <h3 className="font-display text-sm font-600 text-ink">{action.title}</h3>
          </div>
          <p className="mt-1 text-[13px] text-grey-600">{action.rationale}</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[10px]">
        <span className="rounded border border-grey-200 bg-grey-50 px-1.5 py-0.5 font-mono text-grey-600">{action.connector}</span>
        <span className="rounded border border-tcs-300/50 bg-tcs-600/5 px-1.5 py-0.5 font-mono text-tcs-700">{action.contract}</span>
        <button onClick={() => setShowPayload((v) => !v)} className="ml-auto font-600 text-tcs-600 hover:underline">{showPayload ? "hide payload" : "review payload"}</button>
      </div>

      {showPayload && (
        <pre className="mt-2 overflow-auto rounded-lg bg-tcs-900 p-3 font-mono text-[11px] leading-relaxed text-grey-200">{JSON.stringify(action.payload, null, 2)}</pre>
      )}

      <div className="mt-3 border-t border-grey-100 pt-3">
        {state === "proposed" && (
          <div className="flex items-center gap-2">
            <button onClick={approve} className="rounded-lg bg-tcs-800 px-4 py-1.5 text-xs font-600 text-white hover:bg-tcs-700">Approve & execute</button>
            <button onClick={() => { setState("declined"); onDone(); }} className="rounded-lg border border-grey-200 px-4 py-1.5 text-xs font-600 text-grey-600 hover:border-grey-400">Decline</button>
            <span className="ml-auto text-[11px] text-grey-400">human approval required</span>
          </div>
        )}
        {state === "executing" && <Spinner label="Executing against connector…" />}
        {state === "executed" && result && (
          <div className="flex items-center gap-2 text-[13px]">
            <span className="rounded-full bg-seal/10 px-2 py-0.5 text-[10px] font-700 text-seal">ACK {result.code}</span>
            <span className="font-mono text-seal">{result.receipt}</span>
            <span className="ml-auto font-mono text-[11px] text-grey-400">{result.latency_ms}ms</span>
          </div>
        )}
        {state === "declined" && <span className="text-[13px] text-grey-400">Declined — no action taken.</span>}
      </div>
    </div>
  );
}

export function ActionCenter({ date }: { date?: string }) {
  const [actions, setActions] = useState<Action[] | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [, force] = useState(0);

  useEffect(() => {
    api.actions(date).then((r) => setActions(r.actions));
    api.alerts(date).then((r) => setAlerts(r.alerts));
  }, [date]);

  if (!actions) return <Spinner label="Agent assessing the book…" />;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-tcs-300/40 bg-tcs-800/5 p-3 text-xs text-tcs-800">
        <span className="font-600">Agent-proposed actions · human-in-the-loop.</span> The agent recommends downstream writes from today's findings; nothing executes without your approval. Connectors are simulated — receipts are deterministic.
      </div>

      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        <AlertFeed alerts={alerts} onAct={(id) => setHighlight(id)} />
        <div>
          <SectionLabel>Recommended actions · {actions.length}</SectionLabel>
          <div className="space-y-3">
            {actions.map((a) => (
              <ActionCard key={a.id} action={a} highlight={highlight === a.id} onDone={() => force((n) => n + 1)} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
