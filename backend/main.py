"""
main.py — FastAPI service for P&L Explain.

Serves the grounded engine over HTTP and (in production) the built React SPA
from /app/backend/static at "/". Offline-stub narration is the default, so the
app is fully demonstrable with no API key and no external dependency.
"""

from __future__ import annotations

import os
from datetime import date, datetime
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import engine
import grounding

app = FastAPI(title="P&L Explain", version="1.0.0")
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"],
)

DEFAULT_DATE = date(2026, 6, 11)


def _parse_date(s: str | None) -> date:
    if not s:
        return DEFAULT_DATE
    try:
        return datetime.strptime(s, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(400, f"Bad date '{s}', expected YYYY-MM-DD")


# --------------------------------------------------------------------------- #
# Meta
# --------------------------------------------------------------------------- #
@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "version": "1.0.0",
        "mode": "gemini" if os.environ.get("GEMINI_API_KEY") else "stub",
        "tagline": "Numbers by the engine. Story by GenAI. Judgement by you.",
    }


@app.get("/api/desks")
def desks():
    return {"desks": engine.DESKS, "factors": engine.DESK_FACTORS, "asset_class": engine.ASSET_CLASS}


# --------------------------------------------------------------------------- #
# Auth (stub identity for the demo shell)
# --------------------------------------------------------------------------- #
class LoginReq(BaseModel):
    username: str
    password: str = ""


@app.post("/api/login")
def login(req: LoginReq):
    if not req.username:
        raise HTTPException(401, "username required")
    return {
        "token": f"demo-{req.username}",
        "user": {"name": req.username, "role": "Chief Risk Officer",
                 "desk_access": [d["id"] for d in engine.DESKS]},
    }


# --------------------------------------------------------------------------- #
# Dashboard / Intraday Flash — pure engine, no narration
# --------------------------------------------------------------------------- #
@app.get("/api/book")
def book(date: str | None = None):
    return engine.run_book(_parse_date(date))


# --------------------------------------------------------------------------- #
# Explain Deep Dive — facts + grounded narrative
# --------------------------------------------------------------------------- #
@app.get("/api/explain")
def explain(date: str | None = None, desk: str | None = None):
    facts = engine.build_facts(_parse_date(date), desk)
    q = (f"Explain the P&L for {desk}." if desk
         else "Give the firm-wide morning P&L summary.")
    narr = grounding.narrate(facts, q)
    return {"facts": facts, "narration": narr}


# --------------------------------------------------------------------------- #
# Forensic — root-cause drill into the unexplained bucket
# --------------------------------------------------------------------------- #
@app.get("/api/forensic")
def forensic(date: str | None = None, desk: str | None = None):
    d0 = _parse_date(date)
    book = engine.run_book(d0)
    # If no desk given, pick the desk with the largest active-anomaly impact.
    if not desk:
        candidates = [x for x in book["desks"] if x["anomaly"].get("active")]
        if candidates:
            desk = max(candidates,
                       key=lambda x: abs(x["anomaly"]["impact"]))["id"]
        else:
            desk = max(book["desks"], key=lambda x: abs(x["unexplained"]))["id"]
    facts = engine.build_facts(d0, desk)
    target = facts["desks"][0]
    q = (f"Perform root-cause analysis on the unexplained P&L for "
         f"{target['name']}.")
    narr = grounding.narrate(facts, q)
    return {"desk": desk, "facts": facts, "narration": narr,
            "anomaly": target["anomaly"]}


# --------------------------------------------------------------------------- #
# Gemini Agent — "ask the portfolio"
# --------------------------------------------------------------------------- #
def _extras_for(d0):
    """Feeds + stress context for the pipeline, plus the numbers they cite."""
    feeds = engine.feed_health(d0)
    st = engine.stress(d0)
    extra_nums = {float(len(feeds)), float(len([f for f in feeds if f["status"] == "ok"])),
                  float(len(st["scenarios"])), st["worst_total"]}
    for f in feeds:
        if f["status"] != "ok":
            extra_nums.add(round(f["latency_ms"]))
            extra_nums.add(f["latency_ms"])
    return {"feeds": feeds, "stress": st}, extra_nums


@app.get("/api/investigate")
def investigate(date: str | None = None, desk: str | None = None, lens: str = "attribution"):
    d0 = _parse_date(date)
    facts = engine.build_facts(d0, desk)
    extras, extra_nums = _extras_for(d0)
    facts["allowed_numbers"] = sorted(set(facts["allowed_numbers"]) | extra_nums)
    q = (f"Executive summary for {desk}." if desk else "Firm-wide executive summary.")
    return {"facts": facts, **grounding.investigate(facts, q, extras, lens)}


class AgentReq(BaseModel):
    question: str
    date: str | None = None
    desk: str | None = None


@app.post("/api/agent")
def agent(req: AgentReq):
    d0 = _parse_date(req.date)
    facts = engine.build_facts(d0, req.desk)
    extras, extra_nums = _extras_for(d0)
    facts["allowed_numbers"] = sorted(set(facts["allowed_numbers"]) | extra_nums)
    inv = grounding.investigate(facts, req.question, extras)
    return {"question": req.question, "facts": facts,
            "stages": inv["stages"], "narration": inv["summary"]}


@app.get("/api/positions")
def positions(date: str | None = None, desk: str = "fxo"):
    return {"desk": desk, **engine.desk_positions(_parse_date(date), desk)}


@app.get("/api/feeds")
def feeds(date: str | None = None):
    return {"feeds": engine.feed_health(_parse_date(date))}


@app.get("/api/history")
def history(date: str | None = None, days: int = 20):
    return engine.history(_parse_date(date), days)


@app.get("/api/backtest")
def backtest(date: str | None = None, days: int = 40):
    return engine.var_backtest(_parse_date(date), days)


@app.get("/api/stress")
def stress(date: str | None = None):
    return engine.stress(_parse_date(date))


@app.get("/api/stress/presets")
def stress_presets():
    return {"presets": engine.SHOCK_PRESETS}


class StressReq(BaseModel):
    date: str | None = None
    shocks: dict | None = None


@app.post("/api/stress/run")
def stress_run(req: StressReq):
    return engine.stress_dynamic(_parse_date(req.date), req.shocks)


@app.get("/api/integration")
def integration():
    return {"simulated": True,
            "node": {"name": "P&L Explain", "stack": ["Ingestion", "BigQuery ledger",
                     "Vertex AI agents", "AlloyDB cache", "Validation gate"]},
            "sources": engine.SOURCES, "consumers": engine.CONSUMERS}


class IntegrationReq(BaseModel):
    date: str | None = None
    shocks: dict | None = None


@app.post("/api/integration/run")
def integration_run(req: IntegrationReq):
    return engine.integration_run(_parse_date(req.date), req.shocks)


# --------------------------------------------------------------------------- #
# Audit & Compliance — FRTB-ALIGNED export template (not a compliance claim)
# --------------------------------------------------------------------------- #
@app.get("/api/export")
def export(date: str | None = None):
    d0 = _parse_date(date)
    book = engine.run_book(d0)
    rows = [{
        "desk": x["name"], "total_pnl": x["total_pnl"],
        "unexplained": x["unexplained"], "var_used": x["var_used"],
        "var_limit": x["var_limit"], "breach": x["breach"],
    } for x in book["desks"]]
    return {
        "template": "FRTB-aligned P&L attribution (illustrative)",
        "disclaimer": ("Template structure aligned to FRTB PLA reporting. "
                       "Not a regulatory submission or compliance attestation."),
        "business_date": book["business_date"],
        "firm_total_pnl": book["firm_total_pnl"],
        "firm_unexplained": book["firm_unexplained"],
        "rows": rows,
    }


@app.get("/api/actions")
def actions(date: str | None = None):
    return {"actions": engine.proposed_actions(_parse_date(date))}


class ExecReq(BaseModel):
    action_id: str
    date: str | None = None


@app.post("/api/action/execute")
def action_execute(req: ExecReq):
    return engine.execute_action(_parse_date(req.date), req.action_id)


@app.get("/api/frtb/pla")
def frtb_pla(date: str | None = None, days: int = 250):
    return engine.frtb_pla(_parse_date(date), days)


@app.get("/api/alerts")
def alerts(date: str | None = None):
    return {"alerts": engine.alert_feed(_parse_date(date))}


import iac
import brief
from fastapi import Response


@app.get("/api/lineage")
def lineage(date: str | None = None, desk: str | None = None):
    return engine.lineage(_parse_date(date), desk)


class ValidateReq(BaseModel):
    text: str
    date: str | None = None
    desk: str | None = None


@app.post("/api/validate")
def validate(req: ValidateReq):
    facts = engine.build_facts(_parse_date(req.date), req.desk)
    extras, extra_nums = _extras_for(_parse_date(req.date))
    facts["allowed_numbers"] = sorted(set(facts["allowed_numbers"]) | extra_nums)
    return grounding.validate_detailed(req.text, facts)


@app.get("/api/brief")
def cro_brief(date: str | None = None):
    pdf = brief.build_brief_pdf(_parse_date(date))
    fn = f"CRO-Brief-{_parse_date(date).isoformat()}.pdf"
    return Response(content=pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{fn}"'})


@app.get("/api/connectivity")
def connectivity(date: str | None = None):
    vlive = grounding.ping_gemini()
    return engine.connectivity(_parse_date(date), vertex_live=vlive if vlive.get("configured") else None)


@app.get("/api/observability")
def observability(date: str | None = None):
    return engine.observability(_parse_date(date))


@app.get("/api/iac")
def iac_view():
    return {"files": iac.iac_files()}


# --------------------------------------------------------------------------- #
# Static SPA (production). Mounted last so /api/* always wins.
# --------------------------------------------------------------------------- #
_STATIC = Path(__file__).parent / "static"
if _STATIC.exists():
    app.mount("/assets", StaticFiles(directory=_STATIC / "assets"), name="assets")

    @app.get("/{full_path:path}")
    def spa(full_path: str):
        # Serve a real static file if it exists (logo, favicon, etc.), guarding
        # against path traversal; otherwise fall back to index.html for SPA routes.
        if full_path:
            candidate = (_STATIC / full_path).resolve()
            if str(candidate).startswith(str(_STATIC.resolve())) and candidate.is_file():
                return FileResponse(candidate)
        index = _STATIC / "index.html"
        if index.exists():
            return FileResponse(index)
        raise HTTPException(404, "frontend not built")
