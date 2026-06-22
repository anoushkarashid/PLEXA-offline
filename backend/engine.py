"""
engine.py — Deterministic P&L Explain engine (institutional scale).

The engine is the SOLE source of every number in the application. Fully
deterministic: same (business_date, desk) => byte-identical output, so the demo
is rehearsable to the second. GenAI never invents figures — it narrates only
from the FACTS this engine emits, and a validation gate rejects ungrounded
numbers.   "Numbers by the engine. Story by GenAI. Judgement by you."
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass, field, asdict
from datetime import date, timedelta
from typing import Any


def mulberry32(seed: int):
    state = seed & 0xFFFFFFFF

    def rng() -> float:
        nonlocal state
        state = (state + 0x6D2B79F5) & 0xFFFFFFFF
        t = state
        t = ((t ^ (t >> 15)) * (t | 1)) & 0xFFFFFFFF
        t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
        t &= 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0

    return rng


def _seed_from(*parts: Any) -> int:
    raw = "|".join(str(p) for p in parts).encode("utf-8")
    return int.from_bytes(hashlib.sha256(raw).digest()[:4], "big")


# desk: amp = attribution magnitude ($m), var_limit ($m), gross ($bn book)
DESKS = [
    {"id": "fxo",    "name": "FX Options",  "ccy": "USD", "amp": 34, "limit_var": 185, "gross": 28},
    {"id": "rates",  "name": "Rates",       "ccy": "USD", "amp": 46, "limit_var": 240, "gross": 41},
    {"id": "credit", "name": "Credit",      "ccy": "USD", "amp": 29, "limit_var": 160, "gross": 22},
    {"id": "eq",     "name": "Equities",    "ccy": "USD", "amp": 31, "limit_var": 150, "gross": 19},
    {"id": "em",     "name": "EM Macro",    "ccy": "USD", "amp": 26, "limit_var": 120, "gross": 14},
]

# Asset-class-aware risk-factor taxonomy (FRTB SBM-aligned), per desk.
# Each desk is explained only by the factors that actually apply to its asset class.
# The first factor listed is the desk's primary directional driver.
DESK_FACTORS = {
    "fxo":    ["FX Delta", "FX Vega", "FX Gamma", "Carry"],
    "rates":  ["IR DV01", "Curve", "Convexity", "Carry"],
    "credit": ["Credit CS01", "JTD", "IR DV01", "Carry"],
    "eq":     ["Equity Delta", "Equity Gamma", "Dividend", "Carry"],
    "em":     ["IR DV01", "FX Delta", "Credit CS01", "Carry"],
}
# The curvature / non-linear factor whose full revaluation exceeds its linear
# sensitivity proxy — the genuine source of unexplained (HPL − RTPL).
CURVATURE_FACTOR = {"fxo": "FX Gamma", "rates": "Convexity", "credit": "JTD", "eq": "Equity Gamma", "em": None}
ASSET_CLASS = {"fxo": "FX (with optionality)", "rates": "Interest rates", "credit": "Credit",
               "eq": "Equity derivatives", "em": "Cross-asset (EM macro)"}

# Session timeline (London desk hours) for the intraday curve.
SESSION = ["07:00", "08:00", "09:00", "10:00", "11:00", "12:00", "13:00",
           "14:00", "15:00", "16:00", "17:00", "18:00", "19:00", "20:00"]

# Macro driver text per dominant factor — the Macro Context (RAG) agent's angle.
MACRO_BY_FACTOR = {
    "FX Delta": "a directional spot/forward move repricing the delta book",
    "FX Vega": "a step up in implied volatility after the European fixing",
    "FX Gamma": "elevated realised volatility forcing convexity re-hedging into the close",
    "IR DV01": "a parallel shift in the discount curve following rates repricing",
    "Curve": "a steepening/flattening across key-rate tenors",
    "Convexity": "large rate moves surfacing convexity beyond first-order DV01",
    "Credit CS01": "a move in credit spreads repricing the spread book",
    "JTD": "idiosyncratic jump-to-default risk repricing on a name",
    "Equity Delta": "a directional move in the equity underlyings",
    "Equity Gamma": "convexity re-hedging as equity spot moved through strikes",
    "Dividend": "revised dividend expectations across the basket",
    "Carry": "funding, roll-down and accrual on the held book",
}

ANOMALY_LIBRARY = {
    "fxo":    {"kind": "stale_curve", "instrument": "EUR/USD 1Y vol surface",
               "detail": "vol surface node not refreshed after the 14:00 London fixing", "feed": "MX-VOL-EUR"},
    "rates":  {"kind": "broken_feed", "instrument": "USD OIS 5Y point",
               "detail": "OIS discount curve feed dropped for 38 minutes mid-session", "feed": "RTS-OIS-USD"},
    "credit": {"kind": "stale_curve", "instrument": "CDX IG on-the-run",
               "detail": "index spread mark carried over from prior close", "feed": "CDX-IG-OTR"},
    "eq":     {"kind": "mapping_gap", "instrument": "single-stock dividend basket",
               "detail": "two new lines unmapped to the dividend risk factor", "feed": "EQ-DIV-MAP"},
    "em":     {"kind": "broken_feed", "instrument": "USD/TRY spot",
               "detail": "spot feed latency spike during the local close", "feed": "EM-SPOT-TRY"},
}


def _r1(x: float) -> float:
    return round(x, 1)


@dataclass
class DeskResult:
    id: str; name: str; ccy: str; gross: float
    total_pnl: float; prev_pnl: float; dod_delta: float
    attribution: dict[str, float]
    unexplained: float
    rtpl: float                              # risk-theoretical P&L = Σ factor sensitivities (the explained part)
    var_used: float; var_limit: float; var_utilisation: float; breach: bool
    intraday: list[dict]                     # [{t, pnl}]
    dominant: str
    macro: str
    anomaly: dict[str, Any] = field(default_factory=dict)


def _intraday(rng, total: float) -> list[dict]:
    n = len(SESSION)
    raw = [0.0]
    for _ in range(n - 1):
        raw.append(raw[-1] + (rng() - 0.5) * total * 0.55 + (rng() - 0.48) * 6)
    end = raw[-1]
    path = [raw[i] + (total - end) * (i / (n - 1)) for i in range(n)]
    path[0] = 0.0
    path[-1] = total
    return [{"t": SESSION[i], "pnl": _r1(path[i])} for i in range(n)]


def _desk_result(business_date: date, desk: dict) -> DeskResult:
    rng = mulberry32(_seed_from(business_date.isoformat(), desk["id"]))
    amp = desk["amp"]
    factors = DESK_FACTORS[desk["id"]]
    curv = CURVATURE_FACTOR[desk["id"]]

    # Sensitivities-based attribution (RTPL): each applicable risk factor contributes
    # sensitivity x factor-move. The first factor is the desk's primary directional driver.
    attribution: dict[str, float] = {}
    for f in factors:
        attribution[f] = _r1((rng() - 0.5) * 2 * amp * 0.26)
    drv = (1.0 if rng() > 0.5 else -1.0) * (amp * 0.5 + rng() * amp * 0.7)
    attribution[factors[0]] = _r1(attribution[factors[0]] + drv)
    rtpl = _r1(sum(attribution.values()))            # risk-theoretical P&L (explained)
    s = 1.0 if rtpl >= 0 else -1.0

    # Genuine unexplained = full-revaluation P&L (HPL) − RTPL. It is NOT calibrated to a
    # target; it falls out of (a) convexity the linear/reported sensitivities under-capture
    # and (b) basis / cross-effects, and it widens when a data feed is stale (anomaly).
    anomaly = dict(ANOMALY_LIBRARY.get(desk["id"], {}))
    anomaly_active = rng() > 0.55
    curv_contrib = attribution.get(curv, 0.0) if curv else 0.0
    higher_order = curv_contrib * (0.10 + rng() * 0.10) if curv else (rng() - 0.5) * amp * 0.06
    if anomaly_active and anomaly:
        basis = s * max(abs(rtpl), amp * 0.5) * (0.10 + rng() * 0.12)
    else:
        basis = (rng() - 0.5) * amp * 0.05
    hpl = _r1(rtpl + higher_order + basis)           # full-revaluation P&L (reported total)
    resid = _r1(hpl - rtpl)                           # residual ≡ HPL − RTPL, exact
    attribution["Residual"] = resid
    if anomaly_active and anomaly:
        anomaly["impact"] = resid
        anomaly["active"] = True
    else:
        anomaly = {"active": False}

    total = hpl
    prev = _r1(total - (rng() - 0.5) * amp * 1.1)
    dod = _r1(total - prev)

    var_used = _r1(desk["limit_var"] * (0.6 + rng() * 0.55))
    var_limit = float(desk["limit_var"])
    util = round(var_used / var_limit, 2)
    breach = var_used > var_limit

    non_resid = {k: v for k, v in attribution.items() if k != "Residual"}
    dominant = max(non_resid, key=lambda k: abs(non_resid[k]))

    return DeskResult(
        id=desk["id"], name=desk["name"], ccy=desk["ccy"], gross=float(desk["gross"]),
        total_pnl=total, prev_pnl=prev, dod_delta=dod,
        attribution=attribution, unexplained=resid, rtpl=rtpl,
        var_used=var_used, var_limit=var_limit, var_utilisation=util, breach=breach,
        intraday=_intraday(mulberry32(_seed_from(business_date.isoformat(), desk["id"], "intra")), total),
        dominant=dominant, macro=MACRO_BY_FACTOR.get(dominant, "mixed factor drivers"),
        anomaly=anomaly,
    )


def run_book(business_date: date) -> dict[str, Any]:
    desks = [_desk_result(business_date, d) for d in DESKS]
    firm_total = _r1(sum(d.total_pnl for d in desks))
    firm_unexplained = _r1(sum(d.unexplained for d in desks))
    firm_gross = _r1(sum(d.gross for d in desks))
    # firm intraday = sum of desk paths per timestamp
    firm_intraday = [
        {"t": SESSION[i], "pnl": _r1(sum(d.intraday[i]["pnl"] for d in desks))}
        for i in range(len(SESSION))
    ]
    breaches = [d.id for d in desks if d.breach]
    return {
        "business_date": business_date.isoformat(),
        "firm_total_pnl": firm_total,
        "firm_unexplained": firm_unexplained,
        "firm_gross": firm_gross,
        "firm_intraday": firm_intraday,
        "breach_desks": breaches,
        "desks": [asdict(d) for d in desks],
    }


def build_facts(business_date: date, desk_id: str | None = None) -> dict[str, Any]:
    book = run_book(business_date)
    if desk_id:
        desks = [d for d in book["desks"] if d["id"] == desk_id]
        scope = f"desk:{desk_id}"
    else:
        desks = book["desks"]
        scope = "firm"

    allowed: set[float] = {book["firm_total_pnl"], book["firm_unexplained"], book["firm_gross"]}
    for d in desks:
        allowed.update([
            d["total_pnl"], d["prev_pnl"], d["dod_delta"], d["unexplained"], d["rtpl"],
            d["var_used"], d["var_limit"], d["var_utilisation"],
            float(round(d["var_utilisation"] * 100)), d["gross"],
        ])
        allowed.update(d["attribution"].values())
        if d.get("anomaly", {}).get("active"):
            allowed.add(d["anomaly"]["impact"])

    # include integer-rounded forms so prose like "$248m" validates against 247.5
    rounded = {float(round(x)) for x in allowed}
    allowed |= rounded

    return {
        "scope": scope,
        "business_date": book["business_date"],
        "firm_total_pnl": book["firm_total_pnl"],
        "firm_unexplained": book["firm_unexplained"],
        "firm_gross": book["firm_gross"],
        "breach_desks": book["breach_desks"],
        "desks": desks,
        "allowed_numbers": sorted(allowed),
    }


if __name__ == "__main__":
    import json
    b = run_book(date(2026, 6, 11))
    print("firm P&L:", b["firm_total_pnl"], "m | unexplained:", b["firm_unexplained"],
          "m | breaches:", b["breach_desks"])
    print("desks:", [(d["name"], d["total_pnl"], d["dominant"]) for d in b["desks"]])


# =========================================================================== #
# DEPTH LAYER: positions, feed health, multi-day history, backtest, stress
# =========================================================================== #
from datetime import timedelta

POSITION_BOOKS = {
    "fxo":    [("G10 Vanilla", "EUR/USD"), ("G10 Exotics", "GBP/USD"), ("EM FX Opt", "USD/MXN"),
               ("Vol Surface", "USD/JPY"), ("Barriers", "AUD/USD"), ("Digitals", "EUR/GBP")],
    "rates":  [("USD Swaps", "USD 10Y"), ("Govvies", "UST 30Y"), ("Swaptions", "USD 5Y5Y"),
               ("Inflation", "US CPI"), ("Repo", "SOFR"), ("EUR Rates", "EUR 10Y")],
    "credit": [("IG Cash", "CDX IG"), ("HY Cash", "CDX HY"), ("CDS Index", "iTraxx"),
               ("Structured", "CLO AAA"), ("Sovereign", "EM Sov"), ("Financials", "Snr Fin")],
    "eq":     [("Cash Equities", "S&P 500"), ("Index Options", "SPX"), ("Single Stock", "AAPL"),
               ("Dividends", "Div Futures"), ("Convertibles", "CB Index"), ("Volatility", "VIX")],
    "em":     [("EM Local", "MXN Rates"), ("EM Hard Ccy", "BRL Bond"), ("EM FX", "USD/ZAR"),
               ("EM Credit", "EM CDS"), ("Frontier", "TRY"), ("EM Vol", "EM VolX")],
}

FEEDS = [
    {"id": "MX-VOL-EUR", "name": "Murex Vol Surface", "source": "Murex"},
    {"id": "RTS-OIS-USD", "name": "OIS Discount Curve", "source": "Refinitiv"},
    {"id": "CDX-IG-OTR", "name": "CDX Index Marks", "source": "Markit"},
    {"id": "EQ-DIV-MAP", "name": "Dividend Risk Map", "source": "Internal"},
    {"id": "EM-SPOT-TRY", "name": "EM Spot Feed", "source": "Bloomberg"},
    {"id": "BBG-FX-G10", "name": "G10 FX Spot", "source": "Bloomberg"},
    {"id": "SOFR-FIX", "name": "SOFR Fixing", "source": "FRBNY"},
]

STRESS_SCENARIOS = [
    {"id": "rates_up",   "name": "Rates +50bp",        "primary": ["Rho", "Delta"]},
    {"id": "vol_up",     "name": "Vol +5 pts",         "primary": ["Vega", "Gamma"]},
    {"id": "spreads_up", "name": "Credit spreads +25bp","primary": ["Delta", "Carry"]},
    {"id": "equity_dn",  "name": "Equity -5%",         "primary": ["Delta", "Gamma"]},
    {"id": "usd_up",     "name": "USD +2%",            "primary": ["Delta", "Carry"]},
]


def _prev_business_days(end: date, n: int) -> list[date]:
    days, d = [], end
    while len(days) < n:
        if d.weekday() < 5:
            days.append(d)
        d -= timedelta(days=1)
    return list(reversed(days))


def desk_positions(business_date: date, desk_id: str) -> dict:
    desk = next(d for d in DESKS if d["id"] == desk_id)
    res = _desk_result(business_date, desk)
    rng = mulberry32(_seed_from(business_date.isoformat(), desk_id, "pos"))
    books = POSITION_BOOKS[desk_id]
    factors = DESK_FACTORS[desk_id]
    f1, f2 = factors[0], factors[1]
    weights = [rng() + 0.15 for _ in books]
    wsum = sum(weights)
    positions = []
    for (book, instr), w in zip(books, weights):
        share = w / wsum
        pnl = _r1(res.total_pnl * share + (rng() - 0.5) * desk["amp"] * 0.25)
        positions.append({
            "book": book, "instrument": instr,
            "pnl": pnl,
            "var": _r1(res.var_used * share),
            "dominant": factors[int(rng() * len(factors)) % len(factors)],
            "s1": _r1((rng() - 0.5) * desk["amp"]),
            "s2": _r1((rng() - 0.5) * desk["amp"] * 0.6),
        })
    positions.sort(key=lambda p: abs(p["pnl"]), reverse=True)
    return {"factor_labels": [f1, f2], "positions": positions}


def feed_health(business_date: date) -> list[dict]:
    book = run_book(business_date)
    impaired = {d["anomaly"]["feed"] for d in book["desks"] if d["anomaly"].get("active")}
    rng = mulberry32(_seed_from(business_date.isoformat(), "feeds"))
    out = []
    for f in FEEDS:
        if f["id"] in impaired:
            status, latency = "degraded", _r1(180 + rng() * 600)
        else:
            r = rng()
            status = "stale" if r > 0.9 else "ok"
            latency = _r1(8 + rng() * 40)
        out.append({**f, "status": status, "latency_ms": latency})
    return out


def history(business_date: date, days: int = 20) -> dict[str, Any]:
    dates = _prev_business_days(business_date, days)
    firm, by_desk = [], {d["id"]: [] for d in DESKS}
    for dt in dates:
        b = run_book(dt)
        firm.append({"date": dt.isoformat(), "pnl": b["firm_total_pnl"],
                     "unexplained": b["firm_unexplained"]})
        for d in b["desks"]:
            by_desk[d["id"]].append({"date": dt.isoformat(), "pnl": d["total_pnl"],
                                     "var_used": d["var_used"], "var_limit": d["var_limit"],
                                     "breach": d["breach"]})
    return {"dates": [d.isoformat() for d in dates], "firm": firm, "by_desk": by_desk}


def var_backtest(business_date: date, days: int = 40) -> dict[str, Any]:
    dates = _prev_business_days(business_date, days)
    series, exceptions = [], 0
    for dt in dates:
        b = run_book(dt)
        pnl = b["firm_total_pnl"]
        # firm 1-day VaR proxy: scaled RMS of desk VaRs (sub-additive)
        firm_var = _r1((sum(d["var_used"] ** 2 for d in b["desks"]) ** 0.5) * 0.7)
        exc = pnl < -firm_var
        if exc:
            exceptions += 1
        series.append({"date": dt.isoformat(), "pnl": pnl,
                       "var_lower": _r1(-firm_var), "exception": exc})
    return {"series": series, "exceptions": exceptions,
            "observations": len(dates),
            "green_zone": exceptions <= max(1, int(len(dates) * 0.04))}


def stress(business_date: date) -> dict[str, Any]:
    book = run_book(business_date)
    rows = []
    for sc in STRESS_SCENARIOS:
        shocks = STRESS_SCENARIO_SHOCKS.get(sc["id"], {})
        impacts, total = [], 0.0
        for d in book["desks"]:
            imp, _ = _shock_impact(d["id"], shocks)
            impacts.append({"desk": d["name"], "impact": imp})
            total += imp
        rows.append({"id": sc["id"], "name": sc["name"], "impacts": impacts,
                     "total": _r1(total)})
    worst = min(rows, key=lambda r: r["total"])
    return {"scenarios": rows, "worst": worst["name"], "worst_total": worst["total"]}


if __name__ == "__main__":
    bd = date(2026, 6, 11)
    print("positions(fxo):", len(desk_positions(bd, "fxo")["positions"]), "top:", desk_positions(bd, "fxo")["positions"][0])
    print("feeds:", [(f["id"], f["status"]) for f in feed_health(bd)])
    h = history(bd, 20); print("history days:", len(h["dates"]), "firm last:", h["firm"][-1])
    bt = var_backtest(bd, 40); print("backtest exceptions:", bt["exceptions"], "/", bt["observations"], "green:", bt["green_zone"])


# =========================================================================== #
# INTEGRATION FABRIC: connectors, dynamic stress, pull->compute->publish run
# Realistic-but-illustrative system names. In demo mode all connectors are
# SIMULATED (deterministic, seeded) — no live endpoints are contacted.
# =========================================================================== #

# Source systems P&L Explain reads FROM (upstream)
SOURCES = [
    {"id": "murex",   "name": "Murex Trade Capture", "system": "Murex MX.3",
     "transport": "Cloud Storage · Avro", "contract": "trade.v3", "reads": "trade executions"},
    {"id": "mktdata", "name": "Market Data Service", "system": "Bloomberg / Refinitiv",
     "transport": "BigQuery · federated", "contract": "curve.v2", "reads": "curves & vol surfaces"},
    {"id": "riskeng", "name": "Risk Engine", "system": "Greeks & VaR grid",
     "transport": "gRPC", "contract": "sensitivity.v4", "reads": "Greeks & VaR"},
    {"id": "refdata", "name": "Reference Data", "system": "Golden Source",
     "transport": "AlloyDB", "contract": "instrument.v1", "reads": "instrument master"},
    {"id": "scenlib", "name": "Scenario Governance", "system": "Risk Library",
     "transport": "BigQuery", "contract": "scenario.v2", "reads": "approved scenarios"},
]

# Consumer systems P&L Explain writes TO (downstream), each returns an ACK
CONSUMERS = [
    {"id": "limits", "name": "Limit & Control", "system": "Limit Framework",
     "transport": "REST · webhook", "contract": "utilisation.v2", "writes": "stressed utilisation + breach flags"},
    {"id": "cro",    "name": "CRO Executive Layer", "system": "Exec Dashboard",
     "transport": "REST", "contract": "brief.v1", "writes": "worst-case headline"},
    {"id": "frtb",   "name": "FRTB Reporting", "system": "Regulatory Reporting",
     "transport": "Cloud Storage · Parquet", "contract": "frtb.pla.v1", "writes": "stressed capital contribution"},
    {"id": "lake",   "name": "Risk Data Lake", "system": "BigQuery",
     "transport": "BigQuery · insert", "contract": "run.v1", "writes": "persisted run for lineage"},
    {"id": "alerts", "name": "Alerting", "system": "Pub/Sub",
     "transport": "Pub/Sub · publish", "contract": "risk.alert.v1", "writes": "breach events"},
    {"id": "gl",     "name": "GL Reconciliation", "system": "Finance GL",
     "transport": "REST", "contract": "recon.v1", "writes": "P&L attestation"},
]

# Each desk's deterministic sensitivity to the five standard shock axes.
SHOCK_AXES = ["rates", "vol", "credit", "equity", "fx"]
# reference magnitudes so a "standard adverse" shock normalises to ~1 per axis
SHOCK_REF = {"rates": 50.0, "vol": 5.0, "credit": 25.0, "equity": 5.0, "fx": 2.0}
# the standard scenario cards expressed as shock vectors (one model for all stress)
STRESS_SCENARIO_SHOCKS = {
    "rates_up": {"rates": 50}, "vol_up": {"vol": 5}, "spreads_up": {"credit": 25},
    "equity_dn": {"equity": -5}, "usd_up": {"fx": 2},
}


def _shock_impact(desk_id: str, shocks: dict) -> tuple[float, dict]:
    """Directional P&L impact ($m) of a shock vector on a desk, via its sensitivities."""
    sens = desk_sensitivities(desk_id)
    contrib, impact = {}, 0.0
    for ax in SHOCK_AXES:
        norm = float(shocks.get(ax, 0)) / SHOCK_REF[ax]
        c = _r1(-norm * sens[ax])
        contrib[ax] = c
        impact += c
    return _r1(impact), contrib


def desk_sensitivities(desk_id: str) -> dict[str, float]:
    desk = next(d for d in DESKS if d["id"] == desk_id)
    rng = mulberry32(_seed_from(desk_id, "sens"))
    # weight axes by desk character so numbers feel right (rates desk ~ rates, etc.)
    bias = {
        "fxo":    {"vol": 1.6, "fx": 1.4, "rates": 0.6, "equity": 0.5, "credit": 0.3},
        "rates":  {"rates": 1.8, "vol": 0.7, "credit": 0.6, "fx": 0.5, "equity": 0.3},
        "credit": {"credit": 1.8, "rates": 0.8, "equity": 0.6, "vol": 0.4, "fx": 0.3},
        "eq":     {"equity": 1.8, "vol": 1.0, "rates": 0.4, "fx": 0.4, "credit": 0.3},
        "em":     {"fx": 1.7, "rates": 0.9, "credit": 0.9, "equity": 0.5, "vol": 0.6},
    }[desk_id]
    return {ax: _r1((rng() * 0.6 + 0.2) * desk["amp"] * 0.10 * bias[ax]) for ax in SHOCK_AXES}


def stress_dynamic(business_date: date, shocks: dict | None = None) -> dict[str, Any]:
    """Apply shock magnitudes to desk sensitivities. Deterministic.
    shocks: {rates: bp, vol: pts, credit: bp, equity: %, fx: %}."""
    shocks = shocks or {"rates": 50, "vol": 5, "credit": 25, "equity": -5, "fx": 2}
    book = run_book(business_date)
    rows, firm_total = [], 0.0
    breaches = []
    for d in book["desks"]:
        impact, contrib = _shock_impact(d["id"], shocks)
        firm_total += impact
        stressed_var = _r1(d["var_used"] + abs(impact) * 0.8)
        breach = stressed_var > d["var_limit"]
        if breach:
            breaches.append(d["name"])
        rows.append({"desk": d["name"], "id": d["id"], "impact": impact,
                     "contrib": contrib, "stressed_var": stressed_var,
                     "var_limit": d["var_limit"], "breach_under_stress": breach,
                     "base_pnl": d["total_pnl"], "stressed_pnl": _r1(d["total_pnl"] + impact)})
    firm_total = _r1(firm_total)
    worst = min(rows, key=lambda r: r["impact"])
    return {"business_date": book["business_date"], "shocks": shocks,
            "rows": rows, "firm_total": firm_total,
            "worst_desk": worst["desk"], "worst_impact": worst["impact"],
            "breaches_under_stress": breaches}


SHOCK_PRESETS = [
    {"id": "base",     "name": "Standard adverse", "shocks": {"rates": 50, "vol": 5, "credit": 25, "equity": -5, "fx": 2}},
    {"id": "rates_shk","name": "Rates shock",      "shocks": {"rates": 100, "vol": 3, "credit": 15, "equity": -2, "fx": 1}},
    {"id": "risk_off", "name": "Risk-off",         "shocks": {"rates": -40, "vol": 12, "credit": 60, "equity": -12, "fx": 5}},
    {"id": "gfc",      "name": "GFC-style",        "shocks": {"rates": -75, "vol": 20, "credit": 120, "equity": -20, "fx": 8}},
]


def integration_run(business_date: date, shocks: dict | None = None) -> dict[str, Any]:
    """Full pull -> compute -> publish run with deterministic payloads and ACKs."""
    st = stress_dynamic(business_date, shocks)
    book = run_book(business_date)
    rng = mulberry32(_seed_from(business_date.isoformat(), "intg"))

    pulls = []
    for s in SOURCES:
        r = mulberry32(_seed_from(business_date.isoformat(), s["id"]))
        records = int(200 + r() * 18000)
        pulls.append({
            **s, "direction": "in", "status": "ok",
            "records": records, "latency_ms": _r1(8 + r() * 60),
            "as_of": "14:02:11Z",
            "payload": {
                "request": {"op": "READ", "contract": s["contract"], "as_of": business_date.isoformat()},
                "response": {"status": 200, "records": records, "checksum": f"sha256:{int(r()*1e9):09d}"},
            },
        })

    # downstream content depends on the stressed result
    worst_line = f"{st['worst_desk']} {st['worst_impact']}m under worst shock"
    breach_n = len(st["breaches_under_stress"])
    pub_content = {
        "limits": {"stressed_breaches": breach_n, "desks": st["breaches_under_stress"]},
        "cro": {"headline": worst_line, "firm_stress": st["firm_total"]},
        "frtb": {"stressed_capital_addon_m": _r1(abs(st["firm_total"]) * 0.42)},
        "lake": {"run_id": f"run-{business_date.isoformat()}-{int(rng()*1e6):06d}", "rows": len(st["rows"])},
        "alerts": {"event": "STRESS_BREACH" if breach_n else "STRESS_CLEAN", "severity": "high" if breach_n else "info"},
        "gl": {"attested_pnl_m": book["firm_total_pnl"]},
    }
    receipts = {
        "limits": lambda c: f"utilisation updated · {c['stressed_breaches']} breach flag(s)",
        "cro": lambda c: "exec headline posted",
        "frtb": lambda c: f"parquet written · +{c['stressed_capital_addon_m']}m add-on",
        "lake": lambda c: f"inserted {c['rows']} rows · {c['run_id']}",
        "alerts": lambda c: f"published {c['event']} · msg-id {int(rng()*1e9):09d}",
        "gl": lambda c: "attestation acknowledged",
    }
    nd = len(book["desks"])
    pub_records = {"limits": nd, "cro": 1, "frtb": nd, "lake": nd * 3,
                   "alerts": max(breach_n, 1), "gl": nd}
    publishes = []
    for cns in CONSUMERS:
        content = pub_content[cns["id"]]
        publishes.append({
            **cns, "direction": "out", "ack": True, "code": 200,
            "records": pub_records[cns["id"]],
            "latency_ms": _r1(10 + rng() * 80),
            "receipt": receipts[cns["id"]](content),
            "payload": {
                "request": {"op": "WRITE", "contract": cns["contract"], "body": content},
                "response": {"status": 200, "ack": True, "ts": "14:02:13Z"},
            },
        })

    return {
        "business_date": book["business_date"],
        "simulated": True,
        "pulls": pulls,
        "compute": {"records_revalued": sum(p["records"] for p in pulls),
                    "scenarios_run": 1, "worst_desk": st["worst_desk"],
                    "worst_impact": st["worst_impact"], "firm_total": st["firm_total"],
                    "breaches_under_stress": st["breaches_under_stress"]},
        "publishes": publishes,
        "stress": st,
    }


if __name__ == "__main__":
    bd = date(2026, 6, 11)
    run = integration_run(bd, {"rates": 100, "vol": 12, "credit": 60, "equity": -12, "fx": 5})
    print("pulls:", [(p["name"], p["records"]) for p in run["pulls"]])
    print("compute:", run["compute"])
    print("publishes:", [(p["name"], p["receipt"]) for p in run["publishes"]])


# =========================================================================== #
# AGENTIC ACTIONS (human-in-the-loop) + ALERT FEED
# The agent PROPOSES downstream writes; a human approves; execution returns a
# receipt from the (simulated) connector. Actions reuse the integration fabric.
# =========================================================================== #

def _util_pct(d: dict) -> int:
    return int(round(d["var_utilisation"] * 100))


def proposed_actions(business_date: date) -> list[dict]:
    book = run_book(business_date)
    st = stress_dynamic(business_date)
    actions: list[dict] = []
    bd = business_date.isoformat()

    breach_desks = [d for d in book["desks"] if d["breach"]]
    if breach_desks:
        worst = max(breach_desks, key=lambda d: d["var_utilisation"])
        actions.append({
            "id": f"breach_alert-{worst['id']}-{bd}", "title": "Publish VaR breach alert",
            "connector_id": "alerts", "connector": "Alerting · Pub/Sub", "contract": "risk.alert.v1",
            "severity": "high",
            "rationale": f"{worst['name']} VaR at {_util_pct(worst)}% of its ${worst['var_limit']:.0f}m limit (breach).",
            "payload": {"event": "VAR_BREACH", "desk": worst["name"], "utilisation_pct": _util_pct(worst),
                        "var_used_m": worst["var_used"], "severity": "high"},
        })
        actions.append({
            "id": f"limit_ticket-{worst['id']}-{bd}", "title": "Raise limit-review ticket",
            "connector_id": "limits", "connector": "Limit & Control", "contract": "utilisation.v2",
            "severity": "high",
            "rationale": f"Open a review for {worst['name']} ({_util_pct(worst)}% utilisation) with the desk head.",
            "payload": {"action": "OPEN_REVIEW", "desk": worst["name"], "utilisation_pct": _util_pct(worst),
                        "assignee": "desk-head", "priority": "P1"},
        })

    anomaly_desks = [d for d in book["desks"] if d["anomaly"].get("active")]
    if anomaly_desks:
        a = anomaly_desks[0]
        actions.append({
            "id": f"escalate-{a['id']}-{bd}", "title": "Escalate data anomaly to desk head",
            "connector_id": "cro", "connector": "Desk Head · REST", "contract": "brief.v1",
            "severity": "medium",
            "rationale": f"{a['anomaly']['kind'].replace('_',' ')} on {a['anomaly']['instrument']} "
                         f"drove {a['unexplained']:.1f}m unexplained on {a['name']}.",
            "payload": {"action": "ESCALATE", "desk": a["name"], "finding": a["anomaly"]["kind"],
                        "instrument": a["anomaly"]["instrument"], "feed": a["anomaly"]["feed"],
                        "unexplained_m": a["unexplained"]},
        })

    if st["breaches_under_stress"]:
        actions.append({
            "id": f"stress_alert-{bd}", "title": "Publish stressed-breach alert",
            "connector_id": "alerts", "connector": "Alerting · Pub/Sub", "contract": "risk.alert.v1",
            "severity": "medium",
            "rationale": f"{len(st['breaches_under_stress'])} desk(s) breach under standard adverse "
                         f"(firm {st['firm_total']:.1f}m).",
            "payload": {"event": "STRESS_BREACH", "desks": st["breaches_under_stress"],
                        "firm_impact_m": st["firm_total"], "scenario": "standard adverse"},
        })

    # always-available governance actions
    actions.append({
        "id": f"frtb_export-{bd}", "title": "Export FRTB attribution pack",
        "connector_id": "frtb", "connector": "FRTB Reporting", "contract": "frtb.pla.v1", "severity": "low",
        "rationale": "Generate the FRTB-aligned P&L attribution pack for the day.",
        "payload": {"action": "EXPORT", "format": "parquet", "business_date": bd,
                    "firm_pnl_m": book["firm_total_pnl"], "unexplained_m": book["firm_unexplained"]},
    })
    actions.append({
        "id": f"persist_run-{bd}", "title": "Persist run to risk data lake",
        "connector_id": "lake", "connector": "Risk Data Lake · BigQuery", "contract": "run.v1", "severity": "low",
        "rationale": "Persist today's explained run for lineage and audit.",
        "payload": {"action": "INSERT", "table": "risk.explained_runs", "business_date": bd,
                    "rows": len(book["desks"])},
    })
    return actions


def execute_action(business_date: date, action_id: str) -> dict:
    action = next((a for a in proposed_actions(business_date) if a["id"] == action_id), None)
    if not action:
        return {"ok": False, "code": 404, "error": "unknown or stale action"}
    rng = mulberry32(_seed_from(business_date.isoformat(), action_id, "exec"))
    refs = {
        "alerts": f"msg-id {int(rng()*1e9):09d}",
        "limits": f"ticket RISK-{int(rng()*9000)+1000}",
        "cro": f"ack-{int(rng()*1e6):06d}",
        "frtb": f"gs://risk-frtb/{business_date.isoformat()}.parquet",
        "lake": f"run-{business_date.isoformat()}-{int(rng()*1e6):06d}",
    }
    ref = refs.get(action["connector_id"], f"ref-{int(rng()*1e6):06d}")
    receipt_verb = {"alerts": "published", "limits": "ticket created", "cro": "escalated",
                    "frtb": "pack written", "lake": "inserted"}.get(action["connector_id"], "acknowledged")
    return {"ok": True, "code": 200, "action_id": action_id,
            "connector": action["connector"], "contract": action["contract"],
            "receipt": f"{receipt_verb} · {ref}", "ref": ref,
            "latency_ms": _r1(12 + rng() * 90), "ts": "14:02:%02dZ" % int(rng() * 59),
            "response": {"status": 200, "ack": True, "ref": ref}}


def alert_feed(business_date: date) -> list[dict]:
    book = run_book(business_date)
    st = stress_dynamic(business_date)
    feeds = feed_health(business_date)
    alerts: list[dict] = []
    t = 12

    for d in [x for x in book["desks"] if x["breach"]]:
        t += 1
        alerts.append({"id": f"al-var-{d['id']}", "severity": "high", "title": "VaR limit breach",
                       "detail": f"{d['name']} at {_util_pct(d)}% of ${d['var_limit']:.0f}m limit",
                       "desk": d["name"], "ts": f"14:{t:02d}",
                       "suggested_action": f"breach_alert-{d['id']}-{business_date.isoformat()}"})
    for d in [x for x in book["desks"] if x["anomaly"].get("active")]:
        t += 1
        alerts.append({"id": f"al-anom-{d['id']}", "severity": "medium", "title": "Data anomaly detected",
                       "detail": f"{d['anomaly']['kind'].replace('_',' ')} on {d['anomaly']['instrument']}",
                       "desk": d["name"], "ts": f"14:{t:02d}",
                       "suggested_action": f"escalate-{d['id']}-{business_date.isoformat()}"})
    for f in [x for x in feeds if x["status"] != "ok"]:
        t += 1
        alerts.append({"id": f"al-feed-{f['id']}", "severity": "medium", "title": "Market-data feed degraded",
                       "detail": f"{f['name']} {f['status']} · {f['latency_ms']:.0f}ms", "desk": "—",
                       "ts": f"14:{t:02d}", "suggested_action": None})
    if st["breaches_under_stress"]:
        t += 1
        alerts.append({"id": "al-stress", "severity": "medium", "title": "Stressed breach",
                       "detail": f"{len(st['breaches_under_stress'])} desk(s) breach under standard adverse",
                       "desk": "Firm", "ts": f"14:{t:02d}",
                       "suggested_action": f"stress_alert-{business_date.isoformat()}"})
    order = {"high": 0, "medium": 1, "low": 2}
    alerts.sort(key=lambda a: order[a["severity"]])
    return alerts


if __name__ == "__main__":
    bd = date(2026, 6, 11)
    acts = proposed_actions(bd)
    print("proposed actions:", [(a["title"], a["severity"]) for a in acts])
    print("execute first:", execute_action(bd, acts[0]["id"])["receipt"])
    print("alerts:", [(a["severity"], a["title"], a["desk"]) for a in alert_feed(bd)])


# =========================================================================== #
# GCP COMPONENTS, CONNECTIVITY, AI OBSERVABILITY
# Live components are pinged for real when configured; the data-plane is
# simulated in demo mode and provisioned by the Terraform in iac.py.
# =========================================================================== #

GCP_COMPONENTS = [
    {"id": "cloudrun", "name": "Cloud Run", "kind": "Compute", "region": "europe-west2",
     "role": "Serves the API + SPA container", "sla_ms": 50, "live_capable": True},
    {"id": "vertex", "name": "Vertex AI · Gemini", "kind": "GenAI", "region": "europe-west2",
     "role": "Grounded narration & agents", "sla_ms": 1200, "live_capable": True},
    {"id": "vector", "name": "Vertex AI · Vector Search", "kind": "GenAI", "region": "europe-west2",
     "role": "Macro-context RAG index", "sla_ms": 150, "live_capable": False},
    {"id": "bigquery", "name": "BigQuery", "kind": "Data", "region": "EU",
     "role": "P&L ledger & explained runs", "sla_ms": 800, "live_capable": False},
    {"id": "alloydb", "name": "AlloyDB · pgvector", "kind": "Data", "region": "europe-west2",
     "role": "Semantic cache & metadata", "sla_ms": 30, "live_capable": False},
    {"id": "pubsub", "name": "Pub/Sub", "kind": "Messaging", "region": "europe-west2",
     "role": "Streaming P&L & alerts", "sla_ms": 100, "live_capable": False},
    {"id": "storage", "name": "Cloud Storage", "kind": "Data", "region": "EU",
     "role": "Murex dumps & FRTB packs", "sla_ms": 120, "live_capable": False},
    {"id": "artifact", "name": "Artifact Registry", "kind": "Platform", "region": "europe-west2",
     "role": "Container image registry", "sla_ms": 60, "live_capable": False},
    {"id": "secrets", "name": "Secret Manager", "kind": "Security", "region": "europe-west2",
     "role": "Gemini key & service secrets", "sla_ms": 40, "live_capable": False},
    {"id": "identity", "name": "Identity Platform", "kind": "Security", "region": "global",
     "role": "Auth · BeyondCorp Enterprise", "sla_ms": 80, "live_capable": False},
]


def connectivity(business_date: date, vertex_live: dict | None = None) -> dict:
    """Per-component health. `vertex_live` (from a real ping) overrides the
    simulated Vertex status when supplied by the caller."""
    rng = mulberry32(_seed_from(business_date.isoformat(), "conn"))
    out = []
    for c in GCP_COMPONENTS:
        if c["id"] == "vertex" and vertex_live is not None:
            out.append({**c, "status": "live" if vertex_live["ok"] else "error",
                        "latency_ms": vertex_live.get("latency_ms", 0.0),
                        "detail": vertex_live.get("detail", ""), "mode": "live"})
            continue
        lat = _r1(c["sla_ms"] * (0.35 + rng() * 0.5))
        out.append({**c, "status": "healthy", "latency_ms": lat,
                    "detail": f"within SLA ({c['sla_ms']}ms)", "mode": "simulated"})
    healthy = sum(1 for c in out if c["status"] in ("healthy", "live"))
    return {"components": out, "healthy": healthy, "total": len(out)}


def observability(business_date: date) -> dict:
    rng = mulberry32(_seed_from(business_date.isoformat(), "obs"))
    hours = ["07", "08", "09", "10", "11", "12", "13", "14", "15", "16", "17"]
    series = []
    for h in hours:
        series.append({"t": f"{h}:00",
                       "p50": _r1(180 + rng() * 120),
                       "p95": _r1(420 + rng() * 380),
                       "tokens": int(600000 + rng() * 3000000),
                       "cache_hit": _r1(0.55 + rng() * 0.4)})
    requests = int(1400 + rng() * 2600)
    tokens_in = int(sum(s["tokens"] for s in series) * 0.6)
    tokens_out = int(sum(s["tokens"] for s in series) * 0.4)
    cache_hit = _r1(sum(s["cache_hit"] for s in series) / len(series))
    # Gemini Flash pricing approx; the cache avoids the hit-rate fraction of calls.
    cost_uncached = round((tokens_in / 1e6) * 0.075 + (tokens_out / 1e6) * 0.30, 2)
    cost = round(cost_uncached * (1 - cache_hit), 2)
    figures_validated = int(requests * (3 + rng() * 4))
    rejected = int(figures_validated * (0.002 + rng() * 0.01))
    return {
        "business_date": business_date.isoformat(),
        "requests": requests,
        "tokens_in": tokens_in, "tokens_out": tokens_out,
        "cache_hit_rate": cache_hit,
        "p50_ms": _r1(sum(s["p50"] for s in series) / len(series)),
        "p95_ms": _r1(sum(s["p95"] for s in series) / len(series)),
        "p99_ms": _r1(max(s["p95"] for s in series) * 1.3),
        "cost_uncached_usd": cost_uncached,
        "cost_usd": cost,
        "savings_pct": int(round(cache_hit * 100)),
        "cost_per_explain_usd": round(cost / max(requests, 1), 6),
        "figures_validated": figures_validated,
        "ungrounded_blocked": rejected,
        "series": series,
    }


if __name__ == "__main__":
    bd = date(2026, 6, 11)
    cc = connectivity(bd)
    print("components:", cc["healthy"], "/", cc["total"], "healthy")
    o = observability(bd)
    print("obs: reqs", o["requests"], "cache", o["cache_hit_rate"], "p95", o["p95_ms"], "cost$", o["cost_usd"],
          "validated", o["figures_validated"], "blocked", o["ungrounded_blocked"])


# =========================================================================== #
# GLASS-BOX LINEAGE: every figure traces to an engine field + source feed
# =========================================================================== #
def lineage(business_date: date, desk_id: str | None = None) -> dict:
    book = run_book(business_date)
    asof = "14:02:11Z"
    rows = [
        {"label": "Firm P&L", "value": book["firm_total_pnl"], "engine_field": "firm.total_pnl",
         "source": "BigQuery risk.pnl_ledger ← Murex", "as_of": asof},
        {"label": "Firm unexplained", "value": book["firm_unexplained"], "engine_field": "firm.unexplained",
         "source": "engine residual (deterministic)", "as_of": asof},
    ]
    desks = [d for d in book["desks"] if (not desk_id or d["id"] == desk_id)]
    for d in desks:
        rows.append({"label": f"{d['name']} P&L", "value": d["total_pnl"],
                     "engine_field": f"{d['id']}.total_pnl",
                     "source": "BigQuery risk.pnl_ledger ← Murex", "as_of": asof})
        rows.append({"label": f"{d['name']} VaR used", "value": d["var_used"],
                     "engine_field": f"{d['id']}.var_used",
                     "source": "Risk Engine · gRPC sensitivity.v4", "as_of": asof})
        dom = d["dominant"]
        rows.append({"label": f"{d['name']} {dom}", "value": d["attribution"][dom],
                     "engine_field": f"{d['id']}.attribution.{dom}",
                     "source": "Risk Engine · Greeks grid", "as_of": asof})
        if d.get("anomaly", {}).get("active"):
            rows.append({"label": f"{d['name']} anomaly impact", "value": d["anomaly"]["impact"],
                         "engine_field": f"{d['id']}.anomaly.impact",
                         "source": f"feed {d['anomaly']['feed']} (degraded)", "as_of": asof})
    return {"business_date": book["business_date"], "rows": rows}


# =========================================================================== #
# FRTB P&L ATTRIBUTION (PLA) TEST — Basel d457 Spearman + KS, green/amber/red
# Compares hypothetical P&L (HPL, full revaluation) with risk-theoretical P&L
# (RTPL, sensitivities-based) over the observation window. Pure-Python stats.
# =========================================================================== #

def _rank(xs: list[float]) -> list[float]:
    order = sorted(range(len(xs)), key=lambda i: xs[i])
    ranks = [0.0] * len(xs)
    i = 0
    while i < len(xs):
        j = i
        while j + 1 < len(xs) and xs[order[j + 1]] == xs[order[i]]:
            j += 1
        avg = (i + j) / 2.0 + 1.0
        for k in range(i, j + 1):
            ranks[order[k]] = avg
        i = j + 1
    return ranks


def _spearman(a: list[float], b: list[float]) -> float:
    ra, rb = _rank(a), _rank(b)
    n = len(a)
    ma = sum(ra) / n
    mb = sum(rb) / n
    cov = sum((ra[i] - ma) * (rb[i] - mb) for i in range(n))
    va = sum((x - ma) ** 2 for x in ra) ** 0.5
    vb = sum((x - mb) ** 2 for x in rb) ** 0.5
    return cov / (va * vb) if va and vb else 0.0


def _ks_2samp(a: list[float], b: list[float]) -> float:
    sa, sb = sorted(a), sorted(b)
    grid = sorted(set(sa + sb))
    na, nb = len(sa), len(sb)
    d = 0.0
    for g in grid:
        fa = sum(1 for x in sa if x <= g) / na
        fb = sum(1 for x in sb if x <= g) / nb
        d = max(d, abs(fa - fb))
    return d


# per-desk RTPL/HPL divergence (sigma) tuned to give a realistic zone spread
_PLA_SIGMA = {"fxo": 0.10, "rates": 0.14, "credit": 0.34, "eq": 0.18, "em": 0.52}


def _zone(spearman: float, ks: float) -> str:
    s_zone = "green" if spearman >= 0.80 else "amber" if spearman >= 0.70 else "red"
    k_zone = "green" if ks <= 0.09 else "amber" if ks <= 0.12 else "red"
    order = {"green": 0, "amber": 1, "red": 2}
    return s_zone if order[s_zone] >= order[k_zone] else k_zone


def _prev_business_days(end: date, n: int) -> list[date]:
    out: list[date] = []
    d = end
    while len(out) < n:
        if d.weekday() < 5:        # Mon–Fri
            out.append(d)
        d -= timedelta(days=1)
    return list(reversed(out))     # oldest first


def frtb_pla(business_date: date, days: int = 250) -> dict:
    """FRTB P&L Attribution test, computed from the engine's own per-day
    Risk-Theoretical P&L (RTPL = Σ factor sensitivities) and Hypothetical P&L
    (HPL = full revaluation = desk total). Spearman correlation and the
    Kolmogorov–Smirnov statistic are measured over the prior `days` business days
    and mapped to Basel green / amber / red zones."""
    cfg = {d["id"]: d for d in DESKS}
    dates = _prev_business_days(business_date, days)
    book = run_book(business_date)
    rows = []
    counts = {"green": 0, "amber": 0, "red": 0}
    total_addon = 0.0
    for d in book["desks"]:
        desk_cfg = cfg[d["id"]]
        rtpl_series, hpl_series = [], []
        for bd in dates:
            r = _desk_result(bd, desk_cfg)
            rtpl_series.append(r.rtpl)          # sensitivities-based P&L
            hpl_series.append(r.total_pnl)      # full-revaluation P&L
        sp = round(_spearman(hpl_series, rtpl_series), 3)
        ks = round(_ks_2samp(hpl_series, rtpl_series), 3)
        zone = _zone(sp, ks)
        counts[zone] += 1
        # capital treatment: amber = IMA + surcharge; red = standardised approach
        if zone == "amber":
            addon = _r1(desk_cfg["limit_var"] * 0.08)
        elif zone == "red":
            addon = _r1(desk_cfg["limit_var"] * 0.25)
        else:
            addon = 0.0
        total_addon += addon
        rows.append({"desk": d["name"], "id": d["id"], "spearman": sp, "ks": ks,
                     "zone": zone, "capital_addon_m": addon,
                     "rtpl_latest": d["rtpl"], "hpl_latest": d["total_pnl"],
                     "treatment": "Standardised approach (IMA ineligible)" if zone == "red"
                     else "IMA eligible + capital surcharge" if zone == "amber" else "IMA eligible",
                     "observations": days})
    firm_zone = "red" if counts["red"] else "amber" if counts["amber"] else "green"
    return {"business_date": book["business_date"], "observations": days,
            "rows": rows, "counts": counts, "firm_zone": firm_zone,
            "total_capital_addon_m": _r1(total_addon),
            "method": "Spearman & KS over per-day RTPL vs HPL (full revaluation)"}


if __name__ == "__main__":
    r = frtb_pla(date(2026, 6, 11))
    print("firm zone:", r["firm_zone"], "| counts:", r["counts"], "| addon $", r["total_capital_addon_m"], "m")
    for x in r["rows"]:
        print(f"  {x['desk']:<11} spearman={x['spearman']} ks={x['ks']} -> {x['zone'].upper():<6} {x['treatment']}")
