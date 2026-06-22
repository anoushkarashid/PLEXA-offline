"""
brief.py — one-click CRO morning brief as a downloadable PDF "board pack".

Assembled entirely from grounded engine output: numbers from the engine, the
narrative from the validated synthesizer. No figure appears that the engine
did not produce.
"""

from __future__ import annotations

from datetime import date
from pathlib import Path

import warnings
warnings.filterwarnings("ignore", category=DeprecationWarning, module="fpdf")
from fpdf import FPDF

import engine
import grounding

TCS_BLUE = (27, 54, 93)
TCS_MID = (0, 75, 135)
GREY = (74, 85, 104)
LIGHT = (244, 246, 248)
POS = (14, 143, 110)
NEG = (194, 69, 59)
AMBER = (217, 138, 31)

_LOGO = Path(__file__).parent / "static" / "tcs-logo.png"


def _money(x: float) -> str:
    return f"{'+' if x >= 0 else '-'}${abs(x):.1f}m"


class Brief(FPDF):
    def header(self):
        if _LOGO.exists():
            try:
                self.image(str(_LOGO), x=12, y=10, h=9)
            except Exception:
                pass
        self.set_xy(150, 10)
        self.set_font("Helvetica", "B", 9)
        self.set_text_color(*GREY)
        self.cell(48, 5, "TCS x Google Cloud", align="R")
        self.ln(12)

    def footer(self):
        self.set_y(-14)
        self.set_font("Helvetica", "I", 7)
        self.set_text_color(*GREY)
        self.multi_cell(0, 3,
            "Numbers by the engine. Story by GenAI. Judgement by you.  "
            "Figures validated against the deterministic engine; ungrounded values rejected. "
            "Illustrative demo - simulated connectors.", align="C")


def build_brief_pdf(business_date: date) -> bytes:
    book = engine.run_book(business_date)
    facts = engine.build_facts(business_date)
    inv = grounding.investigate(facts, "CRO morning brief")
    st = engine.stress_dynamic(business_date)

    pdf = Brief(orientation="P", unit="mm", format="A4")
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.add_page()
    pdf.set_left_margin(12); pdf.set_right_margin(12)

    # Title
    pdf.set_font("Helvetica", "B", 18); pdf.set_text_color(*TCS_BLUE)
    pdf.cell(0, 9, "CRO Morning Brief", ln=1)
    pdf.set_font("Helvetica", "", 10); pdf.set_text_color(*GREY)
    pdf.cell(0, 5, f"Corporate & Investment Banking   |   {book['business_date']}   |   PLEXA", ln=1)
    pdf.ln(3)

    # Metric band
    metrics = [
        ("Firm P&L", _money(book["firm_total_pnl"]), POS if book["firm_total_pnl"] >= 0 else NEG),
        ("Unexplained", _money(book["firm_unexplained"]), GREY),
        ("VaR breaches", str(len(book["breach_desks"])), NEG if book["breach_desks"] else POS),
        ("Worst stress", _money(st["worst_impact"]), NEG),
    ]
    w = (210 - 24) / 4
    for label, val, col in metrics:
        x = pdf.get_x()
        pdf.set_fill_color(*LIGHT); pdf.rect(x, pdf.get_y(), w - 3, 18, "F")
        pdf.set_xy(x + 3, pdf.get_y() + 3)
        pdf.set_font("Helvetica", "", 8); pdf.set_text_color(*GREY)
        pdf.cell(w - 6, 4, label.upper(), ln=2)
        pdf.set_font("Helvetica", "B", 15); pdf.set_text_color(*col)
        pdf.cell(w - 6, 8, val)
        pdf.set_xy(x + w, pdf.get_y() - 7)
    pdf.ln(22)

    # Executive narrative (grounded)
    pdf.set_font("Helvetica", "B", 11); pdf.set_text_color(*TCS_BLUE)
    pdf.cell(0, 6, "Executive summary", ln=1)
    pdf.set_font("Helvetica", "", 10); pdf.set_text_color(40, 40, 40)
    pdf.multi_cell(0, 5, inv["summary"]["narrative"])
    seal = "Grounded - every figure validated against the engine" if inv["summary"]["grounded"] else "Flagged for review"
    pdf.set_x(12)
    pdf.set_font("Helvetica", "I", 8); pdf.set_text_color(*POS)
    pdf.cell(0, 5, seal, ln=1)
    pdf.ln(3)

    # Desk table
    pdf.set_font("Helvetica", "B", 11); pdf.set_text_color(*TCS_BLUE)
    pdf.cell(0, 6, "Desk summary", ln=1)
    headers = ["Desk", "P&L", "Unexpl.", "Top driver", "VaR", "Status"]
    widths = [40, 26, 28, 42, 24, 26]
    pdf.set_font("Helvetica", "B", 8); pdf.set_fill_color(*TCS_BLUE); pdf.set_text_color(255, 255, 255)
    for h, wd in zip(headers, widths):
        pdf.cell(wd, 7, h, border=0, fill=True, align="L" if h in ("Desk", "Top driver") else "R")
    pdf.ln(7)
    pdf.set_font("Helvetica", "", 9)
    for d in book["desks"]:
        dom = d["dominant"]
        pdf.set_text_color(*GREY)
        pdf.cell(widths[0], 7, d["name"])
        pnl_col = POS if d["total_pnl"] >= 0 else NEG
        pdf.set_text_color(*pnl_col); pdf.cell(widths[1], 7, _money(d["total_pnl"]), align="R")
        pdf.set_text_color(*GREY); pdf.cell(widths[2], 7, _money(d["unexplained"]), align="R")
        pdf.cell(widths[3], 7, f"  {dom} {_money(d['attribution'][dom])}")
        util = int(round(d["var_utilisation"] * 100))
        pdf.set_text_color(*(AMBER if d["breach"] else GREY)); pdf.cell(widths[4], 7, f"{util}%", align="R")
        pdf.set_text_color(*(NEG if d["breach"] else POS)); pdf.cell(widths[5], 7, "BREACH" if d["breach"] else "OK", align="R")
        pdf.ln(7)
        pdf.set_draw_color(226, 232, 240); pdf.line(12, pdf.get_y(), 198, pdf.get_y())

    pdf.ln(4)
    # Attribution by driver — largest mover (the P&L "explain")
    mover = max(book["desks"], key=lambda d: abs(d["total_pnl"]))
    pdf.set_font("Helvetica", "B", 11); pdf.set_text_color(*TCS_BLUE)
    pdf.cell(0, 6, f"P&L attribution by driver - {mover['name']}", ln=1)
    pdf.set_font("Helvetica", "", 9); pdf.set_text_color(*GREY)
    parts = []
    for b, v in mover["attribution"].items():
        label = "Residual (unexplained)" if b == "Residual" else b
        parts.append(f"{label} {_money(v)}")
    pdf.set_x(12); pdf.multi_cell(0, 5, "   ".join(parts[:3]))
    pdf.set_x(12); pdf.multi_cell(0, 5, "   ".join(parts[3:]))
    pdf.set_x(12)
    pdf.set_font("Helvetica", "I", 8); pdf.set_text_color(*POS)
    explained = sum(v for k, v in mover["attribution"].items() if k != "Residual")
    pdf.cell(0, 5, f"Explained {_money(explained)} of {_money(mover['total_pnl'])} P&L; "
                   f"residual {_money(mover['unexplained'])} flagged as unexplained.", ln=1)

    pdf.ln(3)
    # Stress headline
    pdf.set_font("Helvetica", "B", 11); pdf.set_text_color(*TCS_BLUE)
    pdf.cell(0, 6, "Stress (standard adverse)", ln=1)
    pdf.set_font("Helvetica", "", 10); pdf.set_text_color(40, 40, 40)
    breach_txt = ", ".join(st["breaches_under_stress"]) or "none"
    pdf.multi_cell(0, 5,
        f"Firm impact {_money(st['firm_total'])}; worst desk {st['worst_desk']} at {_money(st['worst_impact'])}. "
        f"Desks breaching under stress: {breach_txt}.")

    out = pdf.output()
    return bytes(out)


if __name__ == "__main__":
    data = build_brief_pdf(date(2026, 6, 11))
    Path("/tmp/brief_test.pdf").write_bytes(data)
    print("brief bytes:", len(data))
