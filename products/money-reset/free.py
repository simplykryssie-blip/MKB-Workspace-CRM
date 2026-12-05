"""Builds the free MKB Money Reset Calculator workbook."""
import sys
from openpyxl import Workbook
from openpyxl.styles import Alignment
from common import *

INCOME_ROWS = ["Primary paycheck", "Second paycheck / spouse", "Side hustle", "Child support received", "Benefits / assistance", "Other income"]


def income_sheet(wb, sample):
    ws = wb.create_sheet("Income")
    setup(ws, [30, 16, 18, 18, 36])
    banner(ws, "MKB FINANCIAL GROUP · FREE TOOL", "Income", "Enter take-home pay: the amount that actually reaches your account after taxes and deductions.", 5)
    header(ws, 6, ["Income source", "Amount", "How often", "Monthly amount", "Notes"])
    for i, name in enumerate(INCOME_ROWS):
        r = 7 + i
        inp(ws.cell(r, 1), name, align="left")
        inp(ws.cell(r, 2), sample.get(name, (None,))[0] if sample else None, MONEY)
        inp(ws.cell(r, 3), (sample.get(name, (None, "Every 2 weeks"))[1] if sample else "Every 2 weeks") if i == 0 else "Monthly", align="center")
        calc(ws.cell(r, 4), "=" + monthly_from(f"B{r}", f"C{r}"), MONEY)
        inp(ws.cell(r, 5), None, align="left")
    dropdown(ws, "C7:C12", FREQS, "How often this money comes in.")
    label(ws.cell(14, 3), "TOTAL MONTHLY INCOME", True)
    calc(ws.cell(14, 4), "=SUM(D7:D12)", MONEY, True)
    footer(ws, 16, 5)
    protect(ws)
    return ws


def bills_sheet(wb, sample):
    ws = wb.create_sheet("Bills & Expenses")
    setup(ws, [9, 22, 32, 16, 11, 14, 34])
    banner(ws, "MKB FINANCIAL GROUP · FREE TOOL", "Bills & Expenses", "Enter what each bill costs per month and the day of the month it's due. Leave Due day blank for things you pay every paycheck, like groceries and gas. Bills are already in the order they should be paid.", 7)
    header(ws, 6, ["Pay order", "Category", "Bill / expense", "Monthly amount", "Due day (1-31)", "Split across 2 checks?", "Notes"])
    rows, r = [], 7
    for pri, cat, items in CATS:
        for name in items:
            calc(ws.cell(r, 1), pri, None, True, GOLD_DK, "center")
            calc(ws.cell(r, 2), cat, None, align="left")
            inp(ws.cell(r, 3), name, align="left")
            s = sample.get(name) if sample else None
            inp(ws.cell(r, 4), s[0] if s else 0, MONEY)
            inp(ws.cell(r, 5), s[1] if s and len(s) > 1 else None, "0", "center")
            inp(ws.cell(r, 6), "Yes" if name in SPLIT_DEFAULT else "No", align="center")
            inp(ws.cell(r, 7), None, align="left")
            rows.append((r, pri, cat, name))
            r += 1
    first, last = rows[0][0], rows[-1][0]
    dropdown(ws, f"F{first}:F{last}", ["Yes", "No"], "Yes = save half from the paycheck before, so one check doesn't carry the whole bill.")
    whole(ws, f"E{first}:E{last}", 1, 31, "Day of the month it's due. Leave blank if it comes out of every paycheck.")
    label(ws.cell(last + 1, 3), "TOTAL MONTHLY EXPENSES", True)
    calc(ws.cell(last + 1, 4), f"=SUM(D{first}:D{last})", MONEY, True)
    t0 = last + 4
    section(ws, t0 - 1, "CATEGORY TOTALS", 4, 2)
    header(ws, t0, ["Category", "Monthly", "% of income"], 2)
    tot = {}
    for i, (pri, cat, _) in enumerate(CATS):
        rr = t0 + 1 + i
        calc(ws.cell(rr, 2), cat, None, align="left")
        calc(ws.cell(rr, 3), f"=SUMIF($A${first}:$A${last},{pri},$D${first}:$D${last})", MONEY)
        calc(ws.cell(rr, 4), f"=IF(Income!$D$14=0,0,C{rr}/Income!$D$14)", PCT)
        # tie-breaker so the Top 3 never repeats a category
        ws.cell(rr, 9, f"=C{rr}+{(9 - i)}/1000000").number_format = "0.000000"
        tot[cat] = rr
    ws.column_dimensions["I"].hidden = True
    footer(ws, t0 + len(CATS) + 3, 7)
    ws.freeze_panes = "A7"
    protect(ws)
    return ws, rows, (first, last), (t0 + 1, t0 + len(CATS)), tot


def paycheck_sheet(wb, rows, span, sample):
    ws = wb.create_sheet("Next Paycheck Plan")
    setup(ws, [9, 32, 15, 14, 34, 16, 2, 30, 16])
    banner(ws, "MKB FINANCIAL GROUP · FREE TOOL", "Your Next Paycheck Plan", "Plan your paycheck on payday, before the money is spent. Fill in the three gold boxes. The plan fills itself in, in the order your bills should be paid.", 9)
    B = "'Bills & Expenses'!"
    section(ws, 6, "YOUR PAYCHECK", 5)
    label(ws.cell(7, 1), "This paycheck (take-home)", True); ws.merge_cells("A7:B7")
    inp(ws.cell(7, 3), sample.get("_pay") if sample else f"=ROUND(Income!D14*12/{checks_per_year('C9')},2)", MONEY)
    label(ws.cell(7, 4), "← your average check is filled in; type over it with this check's real amount", color=GRAY, size=9, italic=True)
    label(ws.cell(8, 1), "Payday", True); ws.merge_cells("A8:B8")
    inp(ws.cell(8, 3), sample.get("_payday") if sample else "=TODAY()", DATE)
    label(ws.cell(9, 1), "How often you're paid", True); ws.merge_cells("A9:B9")
    inp(ws.cell(9, 3), "Every 2 weeks", align="center")
    dropdown(ws, "C9", FREQS)
    label(ws.cell(10, 1), "Next payday", True); ws.merge_cells("A10:B10")
    calc(ws.cell(10, 3), "=" + next_payday("C8", "C9"), DATE, True)
    label(ws.cell(11, 1), "This check covers bills due", True); ws.merge_cells("A11:B11")
    calc(ws.cell(11, 3), '=TEXT(C8,"mmm d")&" – "&TEXT(C10-1,"mmm d")', None, True, align="center")
    ws.cell(10, 10, "=" + next_payday("C10", "C9")).number_format = DATE  # payday after next (hidden helper)
    ws.cell(9, 10, "=" + checks_per_year("C9"))
    N, N2, CPY = "$C$10", "$J$10", "$J$9"

    section(ws, 13, "PAY IN THIS ORDER", 6)
    header(ws, 14, ["Pay order", "Bill", "Monthly amount", "Next due", "What to do", "From this check"])
    r = 15
    names = {pri: cat for pri, cat, _ in CATS}
    cur, data_rows = None, []
    for (br, pri, cat, name) in rows:
        if pri != cur:
            cur = pri
            c = ws.cell(r, 1, f"{pri} · {cat.upper()}")
            c.font = font(9, True, GOLD_DK)
            ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=6)
            r += 1
        amt, day, split = f"{B}$D${br}", f"{B}$E${br}", f"{B}$F${br}"
        calc(ws.cell(r, 1), pri, None, False, GRAY, "center")
        calc(ws.cell(r, 2), f"={B}C{br}", None, align="left")
        calc(ws.cell(r, 3), f"=IF({amt}=0,\"\",{amt})", MONEY)
        due = f"$J{r}"
        ws.cell(r, 10, f'=IF(OR({amt}=0,{day}=""),"",{next_due(day, "$C$8")})').number_format = DATE
        calc(ws.cell(r, 4), f'=IF({due}="","",{due})', SHORT, align="center")
        calc(ws.cell(r, 5), f'=IF({amt}=0,"",IF({day}="","Comes out of every check",IF({due}<{N},"Pay by "&TEXT({due},"mmm d"),IF(AND({due}<{N2},{split}="Yes"),"Split: set aside half now","Next check"))))', None, align="left")
        calc(ws.cell(r, 6), f'=IF({amt}=0,0,IF({day}="",ROUND({amt}*12/{CPY},2),IF({due}<{N},{amt},IF(AND({due}<{N2},{split}="Yes"),ROUND({amt}/2,2),0))))', MONEY, True)
        data_rows.append(r)
        r += 1
    ws.column_dimensions["J"].hidden = True
    a, z = data_rows[0], data_rows[-1]
    label(ws.cell(r, 2), "Essentials from this check (1-6)", True)
    calc(ws.cell(r, 6), f'=SUMIF($A${a}:$A${z},"<=6",$F${a}:$F${z})', MONEY, True)
    ess = f"$F${r}"

    # ---- summary panel (H:I)
    section(ws, 6, "WHERE THIS CHECK GOES", 2, 8)
    lines = [
        ("This paycheck", "=C7", True),
        ("Essentials (pay order 1-6)", f"={ess}", False),
        ("Left after essentials", "=I7-I8", True),
        ("Savings first (at least $25)", f'=IF(I9<=0,0,MIN(I9,MAX(25,SUMIF($A${a}:$A${z},7,$F${a}:$F${z}))))', False),
        ("Personal & lifestyle bills", f'=MIN(MAX(0,I9-I10),SUMIF($A${a}:$A${z},8,$F${a}:$F${z}))', False),
        ("Left to give a job", "=MAX(0,I9-I10-I11)", True),
    ]
    for i, (t, f, b) in enumerate(lines):
        label(ws.cell(7 + i, 8), t, b)
        calc(ws.cell(7 + i, 9), f, MONEY, b)
    label(ws.cell(14, 8), "Share of that going to extra debt")
    inp(ws.cell(14, 9), 0.5, PCT)
    label(ws.cell(15, 8), "Debt to pay extra on")
    inp(ws.cell(15, 9), "Smallest or highest-rate debt", align="left")
    label(ws.cell(16, 8), "Extra debt payment", True)
    calc(ws.cell(16, 9), "=ROUND(I12*I14,2)", MONEY, True)
    label(ws.cell(17, 8), "Fun money (guilt-free)", True)
    calc(ws.cell(17, 9), "=I12-I16", MONEY, True)
    label(ws.cell(18, 8), "Left unassigned", True)
    calc(ws.cell(18, 9), "=IF(I9<0,I9,0)", MONEY, True, GREEN)
    msg = ws.cell(20, 8)
    msg.value = '=IF(I9<0,"This check is short by "&TEXT(-I9,"$#,##0")&". Call the biller about moving a due date, or trim Personal & lifestyle until it balances.","Every dollar from this check has a job.")'
    msg.font = font(10, True, BLACK)
    msg.alignment = Alignment(wrap_text=True, vertical="top")
    ws.merge_cells("H20:I22")
    setaside = f'SUMIF($E${a}:$E${z},"Split*",$F${a}:$F${z})'
    sa = ws.cell(23, 8)
    sa.value = f'=IF({setaside}>0,"Set aside "&TEXT({setaside},"$#,##0")&" today for big bills due after your next payday (marked Split). Half now and half next check, so no single check gets crushed.","")'
    sa.font = font(10, False, GOLD_DK)
    sa.fill = fill(INPUT)
    sa.alignment = Alignment(wrap_text=True, vertical="top")
    ws.merge_cells("H23:I26")

    section(ws, 28, "THAT'S ONE PAYCHECK PLANNED", 2, 8)
    t = ws.cell(29, 8, "The Money Reset Planner plans every paycheck for the whole year, splits big bills for you, and sends your leftover into a debt payoff plan with your debt-free date.")
    t.font = font(10, False, "161616")
    t.alignment = Alignment(wrap_text=True, vertical="top")
    ws.merge_cells("H29:I32")
    link(ws.cell(33, 8), PLANNER_URL, "Get the Money Reset Planner · $24 →", 11, True, GOLD_DK)
    ws.merge_cells("H33:I33")
    footer(ws, r + 3, 9)
    ws.freeze_panes = "A15"
    protect(ws)
    return ws


def snapshot_sheet(wb, tots, trange):
    ws = wb.create_sheet("Money Snapshot")
    setup(ws, [36, 18, 16, 4, 40])
    banner(ws, "MKB FINANCIAL GROUP · FREE TOOL", "Your Money Snapshot", "A quick look at your month. It updates as you fill in Income and Bills & Expenses.", 5)
    B = "'Bills & Expenses'!"
    section(ws, 6, "YOUR MONTHLY NUMBERS", 3)
    f0, f1 = trange
    rows = [
        ("Monthly income", "=Income!D14", MONEY),
        ("Monthly expenses (including savings)", f"=SUM({B}C{f0}:C{f1})", MONEY),
        ("Money left after expenses", "=B7-B8", MONEY),
        ("Going to savings", f"={B}C{tots['Savings']}", MONEY),
        ("Going to debt", f"={B}C{tots['Debt minimums']}", MONEY),
    ]
    for i, (t, f, fm) in enumerate(rows):
        label(ws.cell(7 + i, 1), t, i == 2)
        calc(ws.cell(7 + i, 2), f, fm, i == 2)
        calc(ws.cell(7 + i, 3), f"=IF($B$7=0,0,B{7 + i}/$B$7)" if i else "", PCT)
    section(ws, 13, "YOUR TOP 3 SPENDING CATEGORIES", 3)
    header(ws, 14, ["Category", "Monthly", "% of income"])
    for k in range(3):
        r = 15 + k
        key = f"LARGE({B}$I${f0}:$I${f1},{k + 1})"
        calc(ws.cell(r, 1), f"=INDEX({B}$B${f0}:$B${f1},MATCH({key},{B}$I${f0}:$I${f1},0))", None, align="left")
        calc(ws.cell(r, 2), f"=INDEX({B}$C${f0}:$C${f1},MATCH({key},{B}$I${f0}:$I${f1},0))", MONEY)
        calc(ws.cell(r, 3), f"=IF($B$7=0,0,B{r}/$B$7)", PCT)
    n = ws.cell(18, 1, "Your full breakdown, with charts and planned vs. actual spending, is in the Money Reset Planner.")
    n.font = font(9, False, GRAY, True)
    ws.merge_cells("A18:C18")

    section(ws, 6, "WHAT YOUR NUMBERS MAY BE TELLING YOU", 1, 5)
    m = ws.cell(7, 5)
    m.value = ('=IF(B7=0,"Start on the Income tab, then add your bills.",IF(B9>B7*0.05,"You have "&TEXT(B9,"$#,##0")&" left each month. You have room to decide where it goes: savings, extra on a debt, or another goal.",'
               'IF(B9>=0,"You are close to $0 left. Look at your biggest flexible categories (Personal & lifestyle) and see what can come down.",'
               '"Your expenses are "&TEXT(-B9,"$#,##0")&" more than your income. Start with Personal & lifestyle and recurring bills you can cut or renegotiate.")))')
    m.font = font(11, True, BLACK)
    m.alignment = Alignment(wrap_text=True, vertical="top")
    ws.merge_cells("E7:E11")

    section(ws, 13, "YOUR NEXT STEP", 1, 5)
    q = ws.cell(14, 5)
    q.value = '=IF(B11>0,"You pay "&TEXT(B11,"$#,##0")&" a month toward debt. When will it be gone?","Want a plan for every paycheck this year?")'
    q.font = Font(name="Georgia", size=13, bold=True, color=BLACK)
    q.alignment = Alignment(wrap_text=True, vertical="top")
    ws.merge_cells("E14:E15")
    d = ws.cell(16, 5, "Your debt-free date:  — — —   (unlocked in the Planner)")
    d.font = font(10, True, "8A8A8A")
    p = ws.cell(17, 5, "The Money Reset Planner shows the exact month you could be debt-free, how much interest you can save, a plan for every paycheck, and savings goals that hit their dates.")
    p.font = font(10)
    p.alignment = Alignment(wrap_text=True, vertical="top")
    ws.merge_cells("E17:E19")
    ws.row_dimensions[17].height = 18
    link(ws.cell(20, 5), PLANNER_URL, "Get the Money Reset Planner · $24 →", 11, True, GOLD_DK)
    footer(ws, 23, 5)
    protect(ws)
    return ws


def start_sheet(wb):
    ws = wb.active
    ws.title = "Start Here"
    setup(ws, [6, 90])
    banner(ws, "MKB FINANCIAL GROUP · FREE TOOL", "The Money Reset Calculator", "A free tool to see where your money goes and plan your next paycheck before it's spent.", 2)
    section(ws, 6, "HOW TO USE IT", 2)
    steps = [
        "Income: enter the take-home money your household brings in and how often it comes.",
        "Bills & Expenses: enter each bill's monthly amount and the day it's due. Leave the due day blank for groceries, gas and other every-paycheck spending.",
        "Next Paycheck Plan: on payday, enter the check amount and date. The plan shows what to pay, in order, and what to set aside.",
        "Money Snapshot: see your month at a glance and your top spending categories.",
        "Gold boxes are yours to fill in. Everything else does the math for you.",
    ]
    for i, s in enumerate(steps):
        ws.cell(7 + i, 1, i + 1).font = font(11, True, GOLD_DK)
        label(ws.cell(7 + i, 2), s, wrap=True)
        ws.row_dimensions[7 + i].height = 32
    section(ws, 13, "QUICK MONEY RESET", 2)
    for i, q in enumerate(["What am I trying to improve?", "My top money goal this month:", "One expense I want to review:"]):
        label(ws.cell(14 + i * 2, 2), q, True)
        inp(ws.cell(15 + i * 2, 2), None, align="left")
    tip = ws.cell(21, 2, "You don't need a perfect budget. You need a clear picture of where your money goes, and a plan for each paycheck.")
    tip.font = font(10, False, GOLD_DK, True)
    section(ws, 23, "STAY CONNECTED", 2)
    link(ws.cell(24, 2), FB_URL, "Follow Krystal Shanelle on Facebook: weekly money tips, tax reminders and business education")
    link(ws.cell(25, 2), PLANNER_URL, "Ready for the full year? Get the Money Reset Planner · $24")
    link(ws.cell(26, 2), TAX_URL, "Need your taxes done? Start your return with MKB Financial Group")
    note = ws.cell(28, 2, "This tool is for budgeting and education. It is not tax, legal or investment advice. © MKB Financial Group")
    note.font = font(8, False, GRAY, True)
    protect(ws)


def build(path, sample=None):
    sample = sample or {}
    wb = Workbook()
    start_sheet(wb)
    income_sheet(wb, sample.get("income"))
    _, rows, span, trange, tots = bills_sheet(wb, sample.get("bills"))
    paycheck_sheet(wb, rows, span, sample.get("pay"))
    snapshot_sheet(wb, tots, trange)
    for ws in wb.worksheets:
        ws.sheet_view.zoomScale = 100
    wb.properties.creator = "MKB Financial Group"
    wb.properties.title = "MKB Money Reset Calculator"
    wb.save(path)


if __name__ == "__main__":
    build(sys.argv[1])
