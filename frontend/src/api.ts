// api.ts — typed client for the P&L Explain backend.
export interface IntradayPoint { t: string; pnl: number; }

export interface Desk {
  id: string; name: string; ccy: string; gross: number;
  total_pnl: number; prev_pnl: number; dod_delta: number;
  attribution: Record<string, number>; unexplained: number; rtpl: number;
  var_used: number; var_limit: number; var_utilisation: number; breach: boolean;
  intraday: IntradayPoint[]; dominant: string; macro: string;
  anomaly: { active: boolean; kind?: string; instrument?: string; detail?: string; feed?: string; impact?: number; };
}
export interface Book {
  business_date: string; firm_total_pnl: number; firm_unexplained: number; firm_gross: number;
  firm_intraday: IntradayPoint[]; breach_desks: string[]; desks: Desk[];
}
export interface Narration { narrative: string; mode: "gemini" | "stub"; grounded: boolean; violations: number[]; retries: number; }
export interface Stage { id: string; name: string; icon: string; role: string; finding: string; grounded: boolean; violations: number[]; trace?: string; sources?: string[]; }
export interface Facts { scope: string; business_date: string; firm_total_pnl: number; firm_unexplained: number; firm_gross: number; breach_desks: string[]; desks: Desk[]; allowed_numbers: number[]; }
export interface Position { book: string; instrument: string; pnl: number; var: number; dominant: string; s1: number; s2: number; }
export interface Feed { id: string; name: string; source: string; status: string; latency_ms: number; }
export interface HistoryResp { dates: string[]; firm: { date: string; pnl: number; unexplained: number }[]; by_desk: Record<string, { date: string; pnl: number; var_used: number; var_limit: number; breach: boolean }[]>; }
export interface BacktestResp { series: { date: string; pnl: number; var_lower: number; exception: boolean }[]; exceptions: number; observations: number; green_zone: boolean; }
export interface StressResp { scenarios: { id: string; name: string; impacts: { desk: string; impact: number }[]; total: number }[]; worst: string; worst_total: number; }
export interface Connector { id: string; name: string; system: string; transport: string; contract: string; reads?: string; writes?: string; }
export interface Pull extends Connector { status: string; records: number; latency_ms: number; as_of: string; payload: any; }
export interface Publish extends Connector { ack: boolean; code: number; records: number; latency_ms: number; receipt: string; payload: any; }
export interface StressRow { desk: string; id: string; impact: number; contrib: Record<string, number>; stressed_var: number; var_limit: number; breach_under_stress: boolean; base_pnl: number; stressed_pnl: number; }
export interface DynStress { business_date: string; shocks: Record<string, number>; rows: StressRow[]; firm_total: number; worst_desk: string; worst_impact: number; breaches_under_stress: string[]; }
export interface IntegrationRun { business_date: string; simulated: boolean; pulls: Pull[]; publishes: Publish[]; compute: { records_revalued: number; worst_desk: string; worst_impact: number; firm_total: number; breaches_under_stress: string[] }; stress: DynStress; }
export interface Preset { id: string; name: string; shocks: Record<string, number>; }
export interface Action { id: string; title: string; connector_id: string; connector: string; contract: string; severity: string; rationale: string; payload: any; }
export interface Alert { id: string; severity: string; title: string; detail: string; desk: string; ts: string; suggested_action: string | null; }
export interface ExecResult { ok: boolean; code: number; action_id?: string; connector?: string; contract?: string; receipt?: string; ref?: string; latency_ms?: number; ts?: string; error?: string; }
export interface Component { id: string; name: string; kind: string; region: string; role: string; sla_ms: number; live_capable: boolean; status: string; latency_ms: number; detail: string; mode: string; }
export interface Connectivity { components: Component[]; healthy: number; total: number; }
export interface Observability { business_date: string; requests: number; tokens_in: number; tokens_out: number; cache_hit_rate: number; p50_ms: number; p95_ms: number; p99_ms: number; cost_uncached_usd: number; cost_usd: number; savings_pct: number; cost_per_explain_usd: number; figures_validated: number; ungrounded_blocked: number; series: { t: string; p50: number; p95: number; tokens: number; cache_hit: number }[]; }
export interface IacFile { name: string; lang: string; group: string; content: string; }
export interface LineageRow { label: string; value: number; engine_field: string; source: string; as_of: string; }
export interface ValidateDetailed { ok: boolean; checked: { value: number; grounded: boolean; field: string | null }[]; blocked: number[]; }
export interface PlaRow { desk: string; id: string; spearman: number; ks: number; zone: string; capital_addon_m: number; treatment: string; observations: number; }
export interface FrtbPla { business_date: string; observations: number; rows: PlaRow[]; counts: { green: number; amber: number; red: number }; firm_zone: string; total_capital_addon_m: number; }

const j = async (r: Response) => { if (!r.ok) throw new Error(`${r.status} ${r.statusText}`); return r.json(); };
const qs = (o: Record<string, string | undefined>) => { const p = new URLSearchParams(); Object.entries(o).forEach(([k, v]) => v && p.set(k, v)); const s = p.toString(); return s ? `?${s}` : ""; };

export const api = {
  health: () => fetch("/api/health").then(j),
  book: (date?: string) => fetch(`/api/book${qs({ date })}`).then(j) as Promise<Book>,
  explain: (desk?: string, date?: string) => fetch(`/api/explain${qs({ desk, date })}`).then(j) as Promise<{ facts: Facts; narration: Narration }>,
  forensic: (desk?: string, date?: string) => fetch(`/api/forensic${qs({ desk, date })}`).then(j) as Promise<{ desk: string; facts: Facts; narration: Narration; anomaly: Desk["anomaly"] }>,
  investigate: (desk?: string, date?: string, lens?: string) => fetch(`/api/investigate${qs({ desk, date, lens })}`).then(j) as Promise<{ facts: Facts; stages: Stage[]; summary: Narration }>,
  agent: (question: string, desk?: string, date?: string) =>
    fetch("/api/agent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, desk, date }) }).then(j) as Promise<{ question: string; facts: Facts; stages: Stage[]; narration: Narration }>,
  positions: (desk: string, date?: string) => fetch(`/api/positions${qs({ desk, date })}`).then(j) as Promise<{ desk: string; factor_labels: string[]; positions: Position[] }>,
  feeds: (date?: string) => fetch(`/api/feeds${qs({ date })}`).then(j) as Promise<{ feeds: Feed[] }>,
  history: (date?: string, days = 20) => fetch(`/api/history${qs({ date, days: String(days) })}`).then(j) as Promise<HistoryResp>,
  backtest: (date?: string, days = 40) => fetch(`/api/backtest${qs({ date, days: String(days) })}`).then(j) as Promise<BacktestResp>,
  stress: (date?: string) => fetch(`/api/stress${qs({ date })}`).then(j) as Promise<StressResp>,
  stressPresets: () => fetch("/api/stress/presets").then(j) as Promise<{ presets: Preset[] }>,
  stressRun: (shocks: Record<string, number>, date?: string) =>
    fetch("/api/stress/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date, shocks }) }).then(j) as Promise<DynStress>,
  integration: () => fetch("/api/integration").then(j) as Promise<{ simulated: boolean; node: { name: string; stack: string[] }; sources: Connector[]; consumers: Connector[] }>,
  integrationRun: (shocks: Record<string, number> | undefined, date?: string) =>
    fetch("/api/integration/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date, shocks }) }).then(j) as Promise<IntegrationRun>,
  actions: (date?: string) => fetch(`/api/actions${qs({ date })}`).then(j) as Promise<{ actions: Action[] }>,
  executeAction: (action_id: string, date?: string) =>
    fetch("/api/action/execute", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action_id, date }) }).then(j) as Promise<ExecResult>,
  alerts: (date?: string) => fetch(`/api/alerts${qs({ date })}`).then(j) as Promise<{ alerts: Alert[] }>,
  connectivity: (date?: string) => fetch(`/api/connectivity${qs({ date })}`).then(j) as Promise<Connectivity>,
  observability: (date?: string) => fetch(`/api/observability${qs({ date })}`).then(j) as Promise<Observability>,
  iac: () => fetch("/api/iac").then(j) as Promise<{ files: IacFile[] }>,
  lineage: (date?: string, desk?: string) => fetch(`/api/lineage${qs({ date, desk })}`).then(j) as Promise<{ business_date: string; rows: LineageRow[] }>,
  validateText: (text: string, date?: string, desk?: string) =>
    fetch("/api/validate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, date, desk }) }).then(j) as Promise<ValidateDetailed>,
  briefUrl: (date?: string) => `/api/brief${qs({ date })}`,
  frtbPla: (date?: string, days = 250) => fetch(`/api/frtb/pla${qs({ date, days: String(days) })}`).then(j) as Promise<FrtbPla>,
  export: (date?: string) => fetch(`/api/export${qs({ date })}`).then(j),
  login: (username: string) => fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username }) }).then(j),
};

export const m = (x: number) => `${x >= 0 ? "+" : "−"}$${Math.abs(x).toFixed(1)}m`;
export const bn = (x: number) => `$${x.toFixed(0)}bn`;
export const pnlClass = (x: number) => (x > 0 ? "text-pos" : x < 0 ? "text-neg" : "text-grey-600");
export const pnlHex = (x: number) => (x >= 0 ? "#0E8F6E" : "#C2453B");
