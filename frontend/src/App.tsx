import { useEffect, useState } from "react";
import { api, type Book } from "./api";
import { Dashboard, Flash, Explain, Forensic, Agent, Export } from "./surfaces";
import { Integration, StressDynamic } from "./integration";
import { ActionCenter } from "./actions";
import { CloudConsole } from "./cloud";
import { Trust } from "./trust";
import { FrtbPla } from "./frtb";
import { Glossary } from "./glossary";

type View = "dashboard" | "flash" | "explain" | "forensic" | "stress" | "integration" | "actions" | "cloud" | "trust" | "frtb" | "agent" | "export" | "glossary";
const APP_VERSION = "1.0.0";
const NAV: { id: View; label: string }[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "flash", label: "Intraday Flash" },
  { id: "explain", label: "Explain Deep Dive" },
  { id: "forensic", label: "Forensic" },
  { id: "stress", label: "Stress & Scenario" },
  { id: "integration", label: "Integration" },
  { id: "actions", label: "Action Center" },
  { id: "cloud", label: "Cloud & IaC" },
  { id: "trust", label: "Trust & Assurance" },
  { id: "frtb", label: "FRTB PLA" },
  { id: "agent", label: "Gemini Agent" },
  { id: "export", label: "Audit & Export" },
  { id: "glossary", label: "Glossary" },
];

function shiftBusinessDay(iso: string, dir: number): string {
  const d = new Date(iso + "T00:00:00Z");
  do { d.setUTCDate(d.getUTCDate() + dir); } while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
  return d.toISOString().slice(0, 10);
}
function GoogleWord({ size = "text-[13px]" }: { size?: string }) {
  return (<span className={`flex items-center gap-0.5 ${size} font-500`}><span className="text-[#4285F4]">G</span><span className="text-[#EA4335]">o</span><span className="text-[#FBBC05]">o</span><span className="text-[#4285F4]">g</span><span className="text-[#34A853]">l</span><span className="text-[#EA4335]">e</span><span className="ml-1 text-grey-400">Cloud</span></span>);
}
function CoBrand({ dark }: { dark?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className={`grid place-items-center rounded-md ${dark ? "bg-white px-2 py-1" : ""}`}><img src="/tcs-logo.png" alt="TCS" className="h-6 w-auto" /></span>
      <span className={dark ? "text-grey-400" : "text-grey-300"}>×</span>
      <GoogleWord />
    </div>
  );
}

function Login({ onIn }: { onIn: (name: string) => void }) {
  const [name, setName] = useState("");
  const go = async () => { const u = name.trim() || "CRO"; await api.login(u).catch(() => {}); onIn(u); };
  return (
    <div className="grid min-h-screen place-items-center bg-tcs-900 px-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-lift">
        <div className="flex items-center gap-2.5"><img src="/tcs-logo.png" alt="TCS" className="h-7 w-auto" /><span className="text-grey-200">×</span><GoogleWord size="text-sm" /></div>
        <div className="mt-6 font-display text-5xl font-700 tracking-tight text-tcs-900">PLEXA</div>
        <p className="mt-1 text-[11px] font-600 uppercase tracking-[0.22em] text-grey-400">P&amp;L Explain and Attribution</p>
        <p className="mt-3 text-sm text-grey-400">Numbers by the engine. Story by GenAI. Judgement by you.</p>
        <label className="mt-6 block text-xs font-500 uppercase tracking-wide text-grey-400">Sign in as</label>
        <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} placeholder="Chief Risk Officer" className="mt-1.5 w-full rounded-lg border border-grey-200 px-3 py-2.5 text-sm outline-none focus:border-tcs-600 focus:ring-2 focus:ring-tcs-600/20" />
        <button onClick={go} className="mt-4 w-full rounded-lg bg-tcs-800 py-2.5 text-sm font-600 text-white hover:bg-tcs-700">Enter desk</button>
        <p className="mt-4 text-center text-[11px] text-grey-400">Demo identity · Identity Platform / BeyondCorp in production</p>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<string | null>(null);
  const [view, setView] = useState<View>("dashboard");
  const [book, setBook] = useState<Book | null>(null);
  const [mode, setMode] = useState<"stub" | "gemini">("stub");
  const [pickedDesk, setPickedDesk] = useState<string | undefined>();
  const [date, setDate] = useState<string | undefined>();

  useEffect(() => { if (!user) return; api.health().then((h) => setMode(h.mode)).catch(() => {}); }, [user]);
  useEffect(() => { if (!user) return; setBook(null); api.book(date).then((b) => { setBook(b); if (!date) setDate(b.business_date); }).catch(() => {}); }, [user, date]);

  if (!user) return <Login onIn={setUser} />;
  const pick = (id: string) => { setPickedDesk(id); setView("explain"); };

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="flex h-screen w-60 flex-col bg-tcs-900 px-3 py-5">
        <div className="px-2">
          <div className="font-display text-2xl font-700 tracking-tight text-white">PLEXA</div>
          <p className="mb-3 text-[9px] font-600 uppercase tracking-[0.2em] text-grey-400">Explain &amp; Attribution</p>
          <CoBrand dark />
        </div>
        <nav className="thin mt-8 min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">{NAV.map((n) => (
          <button key={n.id} onClick={() => setView(n.id)} className={`flex w-full items-center rounded-lg px-3 py-2.5 text-sm transition ${view === n.id ? "bg-white/10 font-600 text-white" : "text-grey-200 hover:bg-white/5 hover:text-white"}`}>{n.label}</button>
        ))}</nav>
        <div className="px-2 pt-3 text-[10px] leading-relaxed text-grey-300"><div className="border-t border-white/10 pt-3"><div className="mb-1 text-[9px] font-600 uppercase tracking-wide text-grey-400">Powered by Google Cloud</div>Cloud Run · Vertex AI (Gemini) · Vertex AI Vector Search · BigQuery · AlloyDB (pgvector) · Pub/Sub · Cloud Storage · Artifact Registry · Secret Manager · Identity Platform</div><div className="mt-2 font-mono text-[9px] text-grey-400">PLEXA v{APP_VERSION} · frozen release</div></div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col bg-grey-100">
        <header className="flex items-center justify-between border-b border-grey-200 bg-white px-6 py-3">
          <div><h1 className="font-display text-lg font-700 text-ink">{NAV.find((n) => n.id === view)?.label}</h1></div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 rounded-lg border border-grey-200 bg-white px-1 py-1">
              <button onClick={() => date && setDate(shiftBusinessDay(date, -1))} className="grid h-6 w-6 place-items-center rounded text-grey-400 hover:bg-grey-100 hover:text-ink">‹</button>
              <span className="px-1 font-mono text-xs font-600 text-ink">{date ?? "—"}</span>
              <button onClick={() => date && setDate(shiftBusinessDay(date, 1))} className="grid h-6 w-6 place-items-center rounded text-grey-400 hover:bg-grey-100 hover:text-ink">›</button>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-breach/10 px-2.5 py-1 text-[11px] font-600 text-breach" title="Methodology and structure are production-shaped; the figures are synthetic and seeded. In production these come from the bank's pricing/risk engine.">
              <span className="h-1.5 w-1.5 rounded-full bg-breach" />Illustrative data · synthetic figures
            </span>
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-600 ${mode === "gemini" ? "bg-pos/10 text-pos" : "bg-tcs-600/10 text-tcs-600"}`}><span className={`h-1.5 w-1.5 rounded-full ${mode === "gemini" ? "bg-pos" : "bg-tcs-600"}`} />{mode === "gemini" ? "Live · Gemini narration" : "Demo data · simulated feeds"}</span>
            <div className="flex items-center gap-2 border-l border-grey-200 pl-3"><div className="grid h-8 w-8 place-items-center rounded-full bg-tcs-800 text-xs font-600 text-white">{user.slice(0, 1).toUpperCase()}</div><button onClick={() => setUser(null)} className="text-xs text-grey-400 hover:text-neg">Log out</button></div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6">
          {!book ? <div className="text-sm text-grey-400">Loading book…</div> : (<>
            {view === "dashboard" && <Dashboard book={book} date={date} onPick={pick} />}
            {view === "flash" && <Flash book={book} onPick={pick} />}
            {view === "explain" && <Explain deskId={pickedDesk} book={book} date={date} />}
            {view === "forensic" && <Forensic book={book} date={date} />}
            {view === "stress" && <StressDynamic date={date} />}
            {view === "integration" && <Integration date={date} />}
            {view === "actions" && <ActionCenter date={date} />}
            {view === "cloud" && <CloudConsole date={date} />}
            {view === "trust" && <Trust date={date} />}
            {view === "frtb" && <FrtbPla date={date} />}
            {view === "agent" && <Agent />}
            {view === "export" && <Export book={book} date={date} />}
            {view === "glossary" && <Glossary />}
          </>)}
        </main>
      </div>
    </div>
  );
}
