type Term = [string, string];

const GROUPS: { title: string; terms: Term[] }[] = [
  {
    title: "P&L & risk",
    terms: [
      ["PLEXA", "P&L Explain and Attribution — this application"],
      ["P&L", "Profit and Loss — the change in value of a trading book"],
      ["PLA", "P&L Attribution — the test comparing sensitivities-based and full-revaluation P&L"],
      ["RTPL", "Risk-Theoretical P&L — P&L predicted by the desk's risk-factor sensitivities (Σ sensitivity × market move)"],
      ["HPL", "Hypothetical P&L — P&L from full revaluation of the book under the day's actual market moves"],
      ["Unexplained / Residual", "HPL − RTPL: the portion of P&L the linear sensitivities do not capture"],
      ["VaR", "Value-at-Risk — estimated loss not expected to be exceeded at a given confidence level over a holding period"],
      ["DoD", "Day-on-Day — change versus the previous business day"],
    ],
  },
  {
    title: "Risk factors (sensitivities)",
    terms: [
      ["DV01", "Dollar Value of a 1 basis-point move — interest-rate delta"],
      ["CS01", "Credit Spread sensitivity to a 1 basis-point spread move"],
      ["JTD", "Jump-to-Default — loss if an issuer suddenly defaults"],
      ["Delta", "First-order sensitivity to a move in the underlying"],
      ["Gamma", "Sensitivity of delta to the underlying — convexity of an option"],
      ["Vega", "Sensitivity to a change in implied volatility"],
      ["Convexity", "Second-order interest-rate sensitivity beyond DV01"],
      ["Curve", "Sensitivity to changes in the shape of the yield curve (key-rate tenors)"],
      ["Dividend", "Sensitivity to revised dividend expectations"],
      ["Carry", "Funding cost, roll-down and accrual on held positions"],
    ],
  },
  {
    title: "Regulation",
    terms: [
      ["FRTB", "Fundamental Review of the Trading Book — the Basel market-risk capital framework"],
      ["Basel d457", "The Basel Committee document reference defining the PLA test"],
      ["IMA", "Internal Models Approach — a bank using its own models for capital, conditional on passing PLA"],
      ["SA", "Standardised Approach — the regulator-prescribed capital method used when IMA is not permitted"],
      ["SBM", "Sensitivities-Based Method — the FRTB standardised risk-factor structure (Delta / Vega / Curvature per risk class)"],
      ["GIRR", "General Interest Rate Risk — an FRTB risk class"],
      ["CSR", "Credit Spread Risk — an FRTB risk class"],
      ["Spearman", "Spearman rank correlation — one of the two FRTB PLA metrics"],
      ["KS", "Kolmogorov–Smirnov statistic — the maximum distance between two distributions; the second FRTB PLA metric"],
    ],
  },
  {
    title: "Organisation & roles",
    terms: [
      ["CIB", "Corporate & Investment Banking"],
      ["CRO", "Chief Risk Officer"],
      ["GL", "General Ledger — the bank's books of record"],
      ["HITL", "Human-in-the-Loop — a person approves before any action is taken"],
    ],
  },
  {
    title: "Technology & cloud",
    terms: [
      ["GenAI", "Generative AI"],
      ["LLM", "Large Language Model"],
      ["RAG", "Retrieval-Augmented Generation — grounding a model on retrieved documents at query time"],
      ["Grounding gate", "The validator that rejects any number the engine did not produce"],
      ["GCP", "Google Cloud Platform"],
      ["IaC", "Infrastructure as Code — declarative, version-controlled definitions of cloud resources (e.g. Terraform)"],
      ["API", "Application Programming Interface"],
      ["SPA", "Single-Page Application — the PLEXA web front end"],
      ["gRPC", "Google Remote Procedure Call — a high-performance service-to-service protocol"],
      ["TTS", "Text-to-Speech"],
      ["ACK", "Acknowledgement — a downstream system confirming receipt of a write"],
      ["pgvector", "PostgreSQL extension for vector similarity search (used in AlloyDB)"],
    ],
  },
];

export function Glossary() {
  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-tcs-300/40 bg-tcs-800/5 p-3 text-xs text-tcs-800">
        <span className="font-600">Glossary.</span> Every acronym and term used across PLEXA, expanded in full. Numbers are produced by the deterministic engine; the language layer narrates them under the grounding gate.
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        {GROUPS.map((g) => (
          <div key={g.title} className="rounded-xl border border-grey-200 bg-white p-5 shadow-card">
            <div className="mb-3 text-[11px] font-700 uppercase tracking-wide text-grey-400">{g.title}</div>
            <dl className="space-y-2.5">
              {g.terms.map(([t, d]) => (
                <div key={t} className="grid grid-cols-[120px_1fr] gap-3">
                  <dt className="font-mono text-[12.5px] font-600 text-ink">{t}</dt>
                  <dd className="text-[12.5px] leading-relaxed text-grey-600">{d}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </div>
  );
}
