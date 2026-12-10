"""Builds the $24 MKB Money Reset Planner workbook."""
import sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font
from openpyxl.chart import BarChart, LineChart, Reference
from common import *
from free import income_sheet

MONTHS = 240  # debt schedule length (20 years)
NDEBT = 8
DEBTS = ["Credit card 1", "Credit card 2", "Credit card 3", "Personal loan", "Car loan", "Student loan", "Medical bill", "Other debt"]
GOALS = ["Emergency fund", "Car repairs / maintenance", "Holiday / gifts", "Travel", "Home repairs", "Insurance / annual bills", "School / kids", "Other goal"]
B = "'Monthly Budget'!"
DP = "'Debt Payoff'!"


def budget_sheet(wb, sample):
    ws = wb.create_sheet("Monthly Budget")
    setup(ws, [9, 20, 30, 14, 14, 14, 11, 13, 30])
    banner(ws, "MKB FINANCIAL GROUP · MONEY RESET PLANNER", "Monthly Budget", "Plan each bill, then track what you actually spent. Add each bill's due day so the Paycheck Plan knows which check pays it. Leave Due day blank for every-paycheck spending like groceries and gas.", 9)
    header(ws, 6, ["Pay order", "Category", "Bill / expense", "Planned", "Actual", "Difference", "Due day (1-31)", "Split across 2 checks?", "Notes"])
    rows, r = [], 7
    for pri, cat, items in CATS:
        for name in items:
            calc(ws.cell(r, 1), pri, None, True, GOLD_DK, "center")
            calc(ws.cell(r, 2), cat, None, align="left")
            inp(ws.cell(r, 3), name, align="left")
            s = (sample or {}).get(name)
            if name == "Subscriptions":
                calc(ws.cell(r, 4), "=Subscriptions!B29", MONEY)
                ws.cell(r, 9, "From your Subscriptions tab").font = font(9, False, GRAY, True)
            else:
                inp(ws.cell(r, 4), s[0] if s else 0, MONEY)
            inp(ws.cell(r, 5), s[2] if s and len(s) > 2 else 0, MONEY)
            calc(ws.cell(r, 6), f"=D{r}-E{r}", MONEY)
            inp(ws.cell(r, 7), s[1] if s and len(s) > 1 else None, "0", "center")
            inp(ws.cell(r, 8), "Yes" if name in SPLIT_DEFAULT else "No", align="center")
            if name != "Subscriptions":
                inp(ws.cell(r, 9), None, align="left")
            rows.append((r, pri, cat, name))
            r += 1
    a, z = rows[0][0], rows[-1][0]
    dropdown(ws, f"H{a}:H{z}", ["Yes", "No"], "Yes = save half from the paycheck before, so one check doesn't carry the whole bill.")
    whole(ws, f"G{a}:G{z}", 1, 31, "Day of the month it's due. Leave blank if it comes out of every paycheck.")
    label(ws.cell(z + 1, 3), "TOTAL", True)
    for c in "DEF":
        calc(ws[f"{c}{z + 1}"], f"=SUM({c}{a}:{c}{z})", MONEY, True)
    t0 = z + 4
    section(ws, t0 - 1, "CATEGORY TOTALS", 5, 2)
    header(ws, t0, ["Category", "Planned", "Actual", "Difference", "% of income (planned)"], 2)
    tot = {}
    for i, (pri, cat, _) in enumerate(CATS):
        rr = t0 + 1 + i
        calc(ws.cell(rr, 2), cat, None, align="left")
        calc(ws.cell(rr, 3), f"=SUMIF($A${a}:$A${z},{pri},$D${a}:$D${z})", MONEY)
        calc(ws.cell(rr, 4), f"=SUMIF($A${a}:$A${z},{pri},$E${a}:$E${z})", MONEY)
        calc(ws.cell(rr, 5), f"=C{rr}-D{rr}", MONEY)
        calc(ws.cell(rr, 6), f"=IF(Income!$D$14=0,0,C{rr}/Income!$D$14)", PCT)
        tot[cat] = rr
    ws.conditional_formatting.add(f"F{a}:F{z + 1}", __import__("openpyxl").formatting.rule.CellIsRule(operator="lessThan", formula=["0"], font=Font(color=ORANGE, bold=True)))
    footer(ws, t0 + len(CATS) + 3, 9)
    ws.freeze_panes = "A7"
    protect(ws)
    return ws, rows, (a, z), (t0 + 1, t0 + len(CATS)), tot


def datej(j):
    f = "$C$7"
    return (f'IF({f}="Weekly",$C$6+7*({j}-1),IF({f}="Twice a month",EDATE($C$6,INT(({j}-1)/2))+IF(MOD({j}-1,2)=1,15,0),'
            f'IF({f}="Monthly",EDATE($C$6,{j}-1),$C$6+14*({j}-1))))')


def paycheck_sheet(wb, rows, sample):
    ws = wb.create_sheet("Paycheck Plan")
    NC = 53  # a full year of weekly checks, plus one spare column for own dates
    CPY = f"${L(5 + NC + 3)}$9"
    OWN = "My own dates"
    setup(ws, [9, 28, 13, 9] + [12] * NC + [14])
    banner(ws, "MKB FINANCIAL GROUP · MONEY RESET PLANNER", "Paycheck Plan · every check, all year", "Each column is one paycheck. Bills are paid in priority order, big bills marked Split are shared by two checks, $25+ goes to savings first, and the rest gets a job.", 12)
    items = [
        (5, "Take-home per paycheck", sample.get("_pay") if sample else f"=ROUND(Income!D14*12/{CPY},2)", MONEY),
        (6, "First payday to plan", sample.get("_payday") if sample else "=TODAY()", DATE),
        (7, "How often you're paid", "Every 2 weeks", None),
        (8, "Share of leftover to extra debt", 0.5, PCT),
    ]
    for r, t, v, fm in items:
        label(ws.cell(r, 1), t, True)
        ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=2)
        inp(ws.cell(r, 3), v, fm, "center" if r == 7 else "right")
    dropdown(ws, "C7", FREQS + [OWN], "Pick how often you're paid. Odd schedule? Pick My own dates and type each payday in the gold row above the checks.")
    note = ws.cell(6, 5, "Twice a month: the 2nd check is 15 days after the 1st. Odd pay schedule? Pick \"My own dates\" and type each payday in the gold row below (in order). A date typed there also replaces that check's date on any schedule.")
    note.font = font(9, False, GRAY, True)

    first_col = 5
    cols = [L(first_col + i) for i in range(NC)]
    own_rng = f"${cols[0]}$9:${cols[-1]}$9"
    ws[CPY.replace("$", "")] = f'=IF($C$7="{OWN}",IF(COUNT({own_rng})<2,26,ROUND((COUNT({own_rng})-1)*365/MAX(1,MAX({own_rng})-MIN({own_rng})),1)),{checks_per_year("$C$7")})'
    label(ws.cell(9, 2), "Your own paydays (optional)", True, GOLD_DK, 9)
    for c in cols:
        inp(ws[f"{c}9"], None, SHORT, "center")
    label(ws.cell(10, 2), "Paycheck #", True, GRAY, 9)
    label(ws.cell(11, 2), "Payday", True)
    for i, c in enumerate(cols):
        ws[f"{c}10"] = i + 1
        ws[f"{c}10"].font = font(9, True, GRAY)
        ws[f"{c}10"].alignment = Alignment(horizontal="center")
        d = ws[f"{c}11"]
        d.value = f'=IF(ISNUMBER({c}$9),{c}$9,IF(OR($C$7="{OWN}",{c}$10>{CPY}),"",{datej(f"{c}$10")}))'
        d.number_format = SHORT
        d.font = font(10, True, "FFFFFF")
        d.fill = fill(BLACK)
        d.alignment = Alignment(horizontal="center")
    # rows 12-13 (hidden): the next two paydays after each check, so each bill lands on the check before it's due
    for i, c in enumerate(cols):
        n1 = cols[i + 1] if i + 1 < NC else None
        gap = f'IF($C$7="{OWN}",IF({c}$10=1,14,MAX(1,{c}$11-{cols[i - 1] if i else c}$11)),0)'
        fb1 = f'IF($C$7="{OWN}",{c}$11+{gap},{datej(f"({c}$10+1)")})'
        ws[f"{c}12"] = f'=IF({c}$11="","",' + (f'IF(ISNUMBER({n1}$11),{n1}$11,{fb1}))' if n1 else f'{fb1})')
        ws[f"{c}13"] = f'=IF({c}$11="","",' + (f'IF(ISNUMBER({n1}$12),{n1}$12,{c}$12+({c}$12-{c}$11)))' if n1 else f'{c}$12+({c}$12-{c}$11))')
        ws[f"{c}12"].number_format = ws[f"{c}13"].number_format = DATE
    ws.row_dimensions[12].hidden = True
    ws.row_dimensions[13].hidden = True
    header(ws, 14, ["Pay order", "Bill", "Monthly", "Due day"] + [""] * NC + ["Year total"])
    for i, c in enumerate(cols):
        ws[f"{c}14"] = f'=IF({c}11="","","Check "&{c}10)'
    r, cur, data = 15, None, []
    for (br, pri, cat, name) in rows:
        if pri != cur:
            cur = pri
            cell = ws.cell(r, 1, f"{pri} · {cat.upper()}")
            cell.font = font(9, True, GOLD_DK)
            r += 1
        amt, day, split = f"{B}$D${br}", f"{B}$G${br}", f"{B}$H${br}"
        calc(ws.cell(r, 1), pri, None, False, GRAY, "center")
        calc(ws.cell(r, 2), f"={B}C{br}", None, align="left")
        calc(ws.cell(r, 3), f"={amt}", MONEY0)
        calc(ws.cell(r, 4), f'=IF({day}="","each",{day})', None, align="center")
        for c in cols:
            A, Bn, C = f"{c}$11", f"{c}$12", f"{c}$13"
            f = (f'=IF({A}="","",IF({amt}=0,0,IF({day}="",ROUND({amt}*12/{CPY},2),'
                 f'IF({split}="Yes",IF({next_due(day, A)}<{Bn},IF({c}$10=1,{amt},ROUND({amt}/2,2)),0)+IF({next_due(day, Bn)}<{C},ROUND({amt}/2,2),0),'
                 f'IF({next_due(day, A)}<{Bn},{amt},0)))))')
            calc(ws[f"{c}{r}"], f, MONEY0)
        calc(ws.cell(r, first_col + NC), f"=SUM({cols[0]}{r}:{cols[-1]}{r})", MONEY0, True)
        data.append(r)
        r += 1
    a, z = data[0], data[-1]
    r += 1
    section(ws, r, "EACH CHECK, BY PRIORITY", 4 + NC + 1)
    r += 1
    summary = {}
    spec = [
        ("pay", "Paycheck", lambda c: f'=IF({c}$11="","",$C$5)'),
        ("ess", "Essentials (1-6)", lambda c: f'=IF({c}$11="","",SUMIF($A${a}:$A${z},"<=6",{c}{a}:{c}{z}))'),
        ("left", "Left after essentials", lambda c: f'=IF({c}$11="","",{c}{{pay}}-{c}{{ess}})'),
        ("sav", "Savings first ($25 minimum)", lambda c: f'=IF({c}$11="","",IF({c}{{left}}<=0,0,MIN({c}{{left}},MAX(25,SUMIF($A${a}:$A${z},7,{c}{a}:{c}{z})))))'),
        ("pers", "Personal & lifestyle", lambda c: f'=IF({c}$11="","",MIN(MAX(0,{c}{{left}}-{c}{{sav}}),SUMIF($A${a}:$A${z},8,{c}{a}:{c}{z})))'),
        ("job", "Left to give a job", lambda c: f'=IF({c}$11="","",MAX(0,{c}{{left}}-{c}{{sav}}-{c}{{pers}}))'),
        ("extra", "Extra debt payment", lambda c: f'=IF({c}$11="","",ROUND({c}{{job}}*$C$8,2))'),
        ("fun", "Fun money", lambda c: f'=IF({c}$11="","",{c}{{job}}-{c}{{extra}})'),
        ("short", "Short by (fix before payday)", lambda c: f'=IF({c}$11="","",IF({c}{{left}}<0,-{c}{{left}},0))'),
    ]
    for key, _, _ in spec:
        summary[key] = r
        r += 1
    for key, t, fn in spec:
        rr = summary[key]
        bold = key in ("left", "job", "extra", "fun")
        label(ws.cell(rr, 2), t, bold)
        for c in cols:
            f = fn(c)
            for k, v in summary.items():
                f = f.replace("{" + k + "}", str(v))
            calc(ws[f"{c}{rr}"], f, MONEY0, bold, ORANGE if key == "short" else ("1E6B45" if key == "fun" else "161616"))
        calc(ws.cell(rr, first_col + NC), f"=SUM({cols[0]}{rr}:{cols[-1]}{rr})", MONEY0, True)
    footer(ws, r + 2, 12)
    ws.freeze_panes = "E15"
    protect(ws)
    return ws, summary, cols


def calc_sheet(wb, name, rank_col, extra_ref):
    ws = wb.create_sheet(name)
    ws.sheet_state = "hidden"
    ws["A1"], ws["B1"] = "Budget", f"=SUM({DP}$D$7:$D$14)+{extra_ref}"
    ws["A3"], ws["A4"], ws["A5"], ws["A6"] = "debt row", "rate/mo", "minimum", "start"
    groups = []
    for p in range(NDEBT):
        c = 3 + 4 * p
        I, M, X, Bc = (L(c + k) for k in range(4))
        groups.append((I, M, X, Bc))
        ws[f"{I}2"] = f"Position {p + 1}"
        ws[f"{I}3"] = f"=MATCH({p + 1},{DP}${rank_col}$7:${rank_col}$14,0)"
        ws[f"{I}4"] = f"=INDEX({DP}$C$7:$C$14,{I}3)/12"
        ws[f"{I}5"] = f"=INDEX({DP}$D$7:$D$14,{I}3)"
        ws[f"{I}6"] = f"=MAX(0,INDEX({DP}$B$7:$B$14,{I}3))"
        ws[f"{Bc}8"] = f"={I}6"
    TOT = L(3 + 4 * NDEBT)
    ws[f"{TOT}8"] = "=" + "+".join(f"{g[3]}8" for g in groups)
    for t in range(1, MONTHS + 1):
        r, pr = 8 + t, 7 + t
        ws[f"A{r}"] = t
        for (I, M, X, Bc) in groups:
            ws[f"{I}{r}"] = f"=ROUND({Bc}{pr}*(1+{I}$4),2)"
            ws[f"{M}{r}"] = f"=MIN({I}$5,{I}{r})"
        ws[f"B{r}"] = f"=$B$1-(" + "+".join(f"{g[1]}{r}" for g in groups) + ")"
        before = []
        for (I, M, X, Bc) in groups:
            given = "+".join(before) if before else "0"
            ws[f"{X}{r}"] = f"=MIN({I}{r}-{M}{r},MAX(0,$B{r}-({given})))"
            ws[f"{Bc}{r}"] = f"=ROUND({I}{r}-{M}{r}-{X}{r},2)"
            before.append(f"{X}{r}")
        ws[f"{TOT}{r}"] = "=" + "+".join(f"{g[3]}{r}" for g in groups)
    end = 8 + MONTHS
    res = end + 2
    ws[f"A{res}"], ws[f"A{res + 1}"] = "months", "interest"
    for (I, M, X, Bc) in groups:
        ws[f"{I}{res}"] = f'=IF({I}6=0,0,COUNTIF({Bc}9:{Bc}{end},">0.005")+1)'
        ws[f"{I}{res + 1}"] = f"=SUM({I}9:{I}{end})-SUM({Bc}8:{Bc}{end - 1})"
    for k, g in enumerate(groups):
        ws.cell(res + 3, 3 + k, f"={g[0]}{res}")
    ws[f"B{res}"] = "=MAX(" + ",".join(f"{g[0]}{res}" for g in groups) + ")"
    ws[f"B{res + 1}"] = "=" + "+".join(f"{g[0]}{res + 1}" for g in groups)
    return {"months": f"'{name}'!$B${res}", "interest": f"'{name}'!$B${res + 1}",
            "pos_months": f"'{name}'!$C${res}:${L(3 + 4 * NDEBT - 1)}${res}", "res": res, "groups": groups, "total": TOT, "name": name}


def pos_months(cs, pos):
    """Months for the debt at rank position `pos` (a cell ref)."""
    r = cs["res"] + 3
    return f"INDEX('{cs['name']}'!$C${r}:${L(2 + NDEBT)}${r},1,{pos})"


def debt_sheet(wb, sample, pay_summary, pay_cols):
    ws = wb.create_sheet("Debt Payoff")
    setup(ws, [24, 15, 11, 14, 10, 10, 16, 12, 4, 30, 18, 18, 18])
    banner(ws, "MKB FINANCIAL GROUP · MONEY RESET PLANNER", "Debt Payoff Plan", "Enter each debt. Pick Snowball or Avalanche and your extra payment. When a debt is paid off, its payment rolls into the next one, and every date updates automatically.", 13)
    header(ws, 6, ["Debt", "Balance owed", "APR %", "Minimum payment", "Avalanche order", "Snowball order", "Paid off", "Months"])
    for i in range(NDEBT):
        r = 7 + i
        s = (sample or {}).get("debts", [])
        d = s[i] if i < len(s) else None
        inp(ws.cell(r, 1), d[0] if d else DEBTS[i], align="left")
        inp(ws.cell(r, 2), d[1] if d else 0, MONEY)
        inp(ws.cell(r, 3), d[2] if d else 0, "0.00%")
        inp(ws.cell(r, 4), d[3] if d else 0, MONEY)
        calc(ws.cell(r, 5), f"=COUNTIF($C$7:$C$14,\">\"&C{r})+COUNTIF($C$7:C{r},C{r})", None, False, GRAY, "center")
        calc(ws.cell(r, 6), f"=COUNTIF($B$7:$B$14,\"<\"&B{r})+COUNTIF($B$7:B{r},B{r})", None, False, GRAY, "center")
    label(ws.cell(15, 1), "TOTAL", True)
    calc(ws["B15"], "=SUM(B7:B14)", MONEY, True)
    calc(ws["D15"], "=SUM(D7:D14)", MONEY, True)

    section(ws, 17, "YOUR PLAN", 4)
    label(ws["A18"], "Strategy", True)
    inp(ws["B18"], (sample or {}).get("strategy", "Avalanche"), align="center")
    dropdown(ws, "B18", ["Avalanche", "Snowball"], "Avalanche = highest interest rate first (least interest). Snowball = smallest balance first (quick wins).")
    label(ws["A19"], "Extra each month", True)
    ex = pay_summary["extra"]
    sugg = f"ROUND(SUM('Paycheck Plan'!{pay_cols[0]}{ex}:{pay_cols[-1]}{ex})/12,0)"
    inp(ws["B19"], (sample or {}).get("extra", f"={sugg}"), MONEY)
    ws["C19"] = f'="From your Paycheck Plan: about "&TEXT({sugg},"$#,##0")&"/mo. Type over it to try another amount."'
    ws["C19"].font = font(9, False, GRAY, True)
    label(ws["A20"], "Plan starts", True)
    inp(ws["B20"], (sample or {}).get("start", "=DATE(YEAR(TODAY()),MONTH(TODAY())+1,1)"), "mmm yyyy")

    aval = calc_sheet(wb, "calc_aval", "E", f"{DP}$B$19")
    snow = calc_sheet(wb, "calc_snow", "F", f"{DP}$B$19")
    none = calc_sheet(wb, "calc_none", "E", "0")
    for i in range(NDEBT):
        r = 7 + i
        m = f'IF($B$18="Snowball",{pos_months(snow, f"F{r}")},{pos_months(aval, f"E{r}")})'
        calc(ws.cell(r, 8), f'=IF(B{r}<=0,"",IF({m}>{MONTHS},"20+ yrs",{m}))', None, align="center")
        calc(ws.cell(r, 7), f'=IF(H{r}="","",IF(H{r}="20+ yrs","Raise payment",EDATE($B$20,H{r}-1)))', "mmm yyyy", True, GREEN, "center")

    # headline + comparison
    sel_m = f'IF($B$18="Snowball",{snow["months"]},{aval["months"]})'
    hl = ws["J6"]
    hl.value = f'=IF(B15<=0,"Add your debts to see your debt-free date.",IF({sel_m}>{MONTHS},"At this payment it will take over 20 years. Raise your extra payment.","You could be debt-free by "&TEXT(EDATE(B20,{sel_m}-1),"mmmm yyyy")&"."))'
    hl.font = Font(name="Georgia", size=15, bold=True, color=BLACK)
    hl.alignment = Alignment(wrap_text=True, vertical="top")
    ws.merge_cells("J6:M8")
    header(ws, 10, ["", "No extra payment", "Snowball", "Avalanche"], 10)
    labels = ["Debt-free", "Months", "Total interest", "Interest saved"]
    for i, t in enumerate(labels):
        label(ws.cell(11 + i, 10), t, True)
    for j, cs in enumerate([none, snow, aval]):
        col = 11 + j
        cl = L(col)
        calc(ws.cell(12, col), f'=IF($B$15<=0,"",IF({cs["months"]}>{MONTHS},"20+ yrs",{cs["months"]}))', None, align="center")
        calc(ws.cell(11, col), f'=IF({cl}12="","",IF({cl}12="20+ yrs","—",EDATE($B$20,{cl}12-1)))', "mmm yyyy", True, align="center")
        calc(ws.cell(13, col), f'=IF($B$15<=0,"",{cs["interest"]})', MONEY0, align="center")
        calc(ws.cell(14, col), f'=IF($B$15<=0,"",{none["interest"]}-{cs["interest"]})', MONEY0, True, GREEN, align="center")
    ws["J16"] = '="Your pick: "&B18&IF(B18="Avalanche"," · pays the least interest"," · first win: your smallest balance goes first")'
    ws["J16"].font = font(10, True, GOLD_DK)
    tip = ws["J17"]
    tip.value = "Snowball = smallest balance first for quick wins. Avalanche = highest rate first to pay the least interest. Either way, stay consistent."
    tip.font = font(9, False, GRAY, True)
    tip.alignment = Alignment(wrap_text=True, vertical="top")
    ws.merge_cells("J17:M19")

    # chart data (selected strategy) on a hidden helper sheet
    ch = wb.create_sheet("calc_chart")
    ch.sheet_state = "hidden"
    ch["A1"], ch["B1"] = "Month", "Total balance"
    for t in range(0, 121):
        ch[f"A{t + 2}"] = f"=EDATE({DP}$B$20,{t}-1)" if t else f"=EDATE({DP}$B$20,-1)"
        ch[f"A{t + 2}"].number_format = "mmm yy"
        ch[f"B{t + 2}"] = f"=IF({DP}$B$18=\"Snowball\",calc_snow!{snow['total']}{8 + t},calc_aval!{aval['total']}{8 + t})"
    lc = LineChart()
    lc.title = "Your total debt, month by month"
    lc.height, lc.width = 7.5, 22
    lc.legend = None
    lc.y_axis.numFmt = '"$"#,##0'
    lc.add_data(Reference(ch, min_col=2, min_row=1, max_row=122), titles_from_data=True)
    lc.set_categories(Reference(ch, min_col=1, min_row=2, max_row=122))
    lc.series[0].graphicalProperties.line.solidFill = BLACK
    lc.series[0].graphicalProperties.line.width = 28000
    ws.add_chart(lc, "A23")
    footer(ws, 40, 13)
    protect(ws)
    return ws, aval, snow, none


def savings_sheet(wb, budget_tot):
    ws = wb.create_sheet("Savings Goals")
    setup(ws, [28, 15, 15, 15, 15, 12, 16, 26])
    banner(ws, "MKB FINANCIAL GROUP · MONEY RESET PLANNER", "Savings Goals & Sinking Funds", "Plan for future expenses so they stop becoming emergencies. Enter a target and a date; the planner works out what to save each month.", 8)
    header(ws, 6, ["Goal", "Target amount", "Saved so far", "Still needed", "Target date", "Months left", "Save each month", "Status"])
    for i, g in enumerate(GOALS):
        r = 7 + i
        inp(ws.cell(r, 1), g, align="left")
        inp(ws.cell(r, 2), 0, MONEY)
        inp(ws.cell(r, 3), 0, MONEY)
        calc(ws.cell(r, 4), f"=MAX(B{r}-C{r},0)", MONEY)
        inp(ws.cell(r, 5), None, "mmm yyyy", "center")
        calc(ws.cell(r, 6), f'=IF(OR(E{r}="",D{r}=0),"",MAX(1,(YEAR(E{r})-YEAR(TODAY()))*12+MONTH(E{r})-MONTH(TODAY())))', "0", align="center")
        calc(ws.cell(r, 7), f'=IF(D{r}=0,0,IF(F{r}="",0,ROUND(D{r}/F{r},2)))', MONEY, True)
        calc(ws.cell(r, 8), f'=IF(B{r}=0,"",IF(D{r}=0,"Done!",IF(E{r}="","Add a target date",IF(F{r}<=2,"Due soon","On the way"))))', None, align="left")
    label(ws["A16"], "TOTAL TO SAVE EACH MONTH", True)
    calc(ws["G16"], "=SUM(G7:G14)", MONEY, True)
    label(ws["A17"], "Your budget plans for savings", True)
    calc(ws["G17"], f"={B}C{budget_tot['Savings']}", MONEY, True)
    m = ws["A19"]
    m.value = '=IF(G16=0,"Add a goal and a target date to see what to save each month.",IF(G17>=G16,"Your budget covers your goals. Nice work.","Your goals need "&TEXT(G16-G17,"$#,##0")&" more a month than your budget plans. Raise Savings in Monthly Budget, push a date out, or lower a target."))'
    m.font = font(11, True, BLACK)
    m.alignment = Alignment(wrap_text=True, vertical="top")
    ws.merge_cells("A19:H21")
    footer(ws, 23, 8)
    protect(ws)
    return ws


def subs_sheet(wb):
    ws = wb.create_sheet("Subscriptions")
    setup(ws, [30, 15, 12, 15, 34])
    banner(ws, "MKB FINANCIAL GROUP · MONEY RESET PLANNER", "Subscription Check", "List every recurring charge. Mark each Keep, Cancel or Review. What you keep flows into your Monthly Budget automatically.", 5)
    header(ws, 6, ["Subscription", "Monthly cost", "Keep?", "Yearly cost", "Notes"])
    for r in range(7, 27):
        inp(ws.cell(r, 1), None, align="left")
        inp(ws.cell(r, 2), 0, MONEY)
        inp(ws.cell(r, 3), "Review", align="center")
        calc(ws.cell(r, 4), f"=B{r}*12", MONEY)
        inp(ws.cell(r, 5), None, align="left")
    dropdown(ws, "C7:C26", ["Keep", "Cancel", "Review"])
    label(ws["A29"], "Monthly subscriptions you're keeping", True)
    calc(ws["B29"], '=SUMIF(C7:C26,"<>Cancel",B7:B26)', MONEY, True)
    label(ws["A30"], "Yearly savings from canceling", True)
    calc(ws["B30"], '=SUMIF(C7:C26,"Cancel",D7:D26)', MONEY, True, GREEN)
    footer(ws, 32, 5)
    protect(ws)
    return ws


def dashboard_sheet(wb, budget_tot, trange, pay_summary, pay_cols, aval, snow, none):
    ws = wb.create_sheet("Dashboard", 1)
    setup(ws, [30, 16, 16, 16, 4, 34, 18])
    banner(ws, "MKB FINANCIAL GROUP · MONEY RESET PLANNER", "Your Dashboard", "Your month at a glance. It updates as you fill in the other tabs.", 7)
    t0, t1 = trange
    section(ws, 6, "THIS MONTH", 4)
    k = [
        ("Monthly income", "=Income!D14", MONEY),
        ("Planned spending (incl. savings)", f"=SUM({B}C{t0}:C{t1})", MONEY),
        ("Actual spending so far", f"=SUM({B}D{t0}:D{t1})", MONEY),
        ("Under (+) or over (−) plan", "=IF(B9=0,0,B8-B9)", MONEY),
        ("Money left (income − planned)", "=B7-B8", MONEY),
        ("Savings rate", f"=IF(B7=0,0,{B}C{budget_tot['Savings']}/B7)", PCT),
    ]
    for i, (t, f, fm) in enumerate(k):
        label(ws.cell(7 + i, 1), t, i in (3, 4))
        calc(ws.cell(7 + i, 2), f, fm, i in (3, 4))

    section(ws, 6, "DEBT-FREE DATE", 2, 6)
    sel = f'IF({DP}$B$18="Snowball",{snow["months"]},{aval["months"]})'
    big = ws["F7"]
    big.value = f'=IF({DP}$B$15<=0,"Add debts on Debt Payoff",IF({sel}>{MONTHS},"Raise your payment",TEXT(EDATE({DP}$B$20,{sel}-1),"mmmm yyyy")))'
    big.font = Font(name="Georgia", size=20, bold=True, color=BLACK)
    ws.merge_cells("F7:G8")
    label(ws["F9"], "Strategy")
    calc(ws["G9"], f"={DP}B18", None, align="center")
    label(ws["F10"], "Total debt")
    calc(ws["G10"], f"={DP}B15", MONEY)
    label(ws["F11"], "Interest saved vs. no extra", True)
    calc(ws["G11"], f'=IF({DP}$B$15<=0,0,{none["interest"]}-IF({DP}$B$18="Snowball",{snow["interest"]},{aval["interest"]}))', MONEY, True, GREEN)
    label(ws["F12"], "Extra each month")
    calc(ws["G12"], f"={DP}B19", MONEY)

    section(ws, 14, "CURRENT PAYCHECK", 4)
    idx = f"IFERROR(MATCH(TODAY(),'Paycheck Plan'!${pay_cols[0]}$11:${pay_cols[-1]}$11,1),1)"
    ws["A15"] = f"=\"Paid \"&TEXT(INDEX('Paycheck Plan'!${pay_cols[0]}$11:${pay_cols[-1]}$11,1,{idx}),\"ddd, mmm d\")"
    ws["A15"].font = font(10, True, GOLD_DK)
    for i, (key, t) in enumerate([("pay", "Paycheck"), ("ess", "Essentials"), ("sav", "Savings"), ("pers", "Personal & lifestyle"), ("extra", "Extra on debt"), ("fun", "Fun money"), ("short", "Short by")]):
        r = 16 + i
        label(ws.cell(r, 1), t, key in ("extra", "fun"))
        rr = pay_summary[key]
        calc(ws.cell(r, 2), f"=INDEX('Paycheck Plan'!${pay_cols[0]}${rr}:${pay_cols[-1]}${rr},1,{idx})", MONEY, key in ("extra", "fun"), ORANGE if key == "short" else "161616")

    section(ws, 14, "SAVINGS & SUBSCRIPTIONS", 2, 6)
    for i, (t, f, fm) in enumerate([
        ("Goals need each month", "='Savings Goals'!G16", MONEY),
        ("Budget plans for savings", "='Savings Goals'!G17", MONEY),
        ("Subscriptions kept / month", "=Subscriptions!B29", MONEY),
        ("Saved yearly by canceling", "=Subscriptions!B30", MONEY),
    ]):
        label(ws.cell(15 + i, 6), t)
        calc(ws.cell(15 + i, 7), f, fm)

    section(ws, 24, "PLANNED VS. ACTUAL BY CATEGORY", 4)
    header(ws, 25, ["Category", "Planned", "Actual", "Difference"])
    for i, (pri, cat, _) in enumerate(CATS):
        r = 26 + i
        br = budget_tot[cat]
        calc(ws.cell(r, 1), cat, None, align="left")
        calc(ws.cell(r, 2), f"={B}C{br}", MONEY)
        calc(ws.cell(r, 3), f"={B}D{br}", MONEY)
        calc(ws.cell(r, 4), f"=B{r}-C{r}", MONEY)
    bc = BarChart()
    bc.type = "bar"
    bc.title = "Planned vs. actual"
    bc.height, bc.width = 8.5, 15
    bc.add_data(Reference(ws, min_col=2, max_col=3, min_row=25, max_row=33), titles_from_data=True)
    bc.set_categories(Reference(ws, min_col=1, min_row=26, max_row=33))
    bc.series[0].graphicalProperties.solidFill = "CFCFCB"
    bc.series[1].graphicalProperties.solidFill = BLACK
    bc.y_axis.numFmt = '"$"#,##0'
    ws.add_chart(bc, "F24")

    section(ws, 36, "MONTHLY RESET QUESTIONS", 7)
    for i, q in enumerate(["What category surprised you this month?", "What can you cut without making life miserable?", "What bill can you renegotiate or shop around?", "How much can you move to savings automatically?", "Which debt gets the extra payment this month?"]):
        label(ws.cell(37 + i, 1), q, True)
        ws.merge_cells(start_row=37 + i, start_column=1, end_row=37 + i, end_column=2)
        inp(ws.cell(37 + i, 3), None, align="left")
        ws.merge_cells(start_row=37 + i, start_column=3, end_row=37 + i, end_column=7)
    footer(ws, 43, 7)
    protect(ws)


def checkin_sheet(wb):
    ws = wb.create_sheet("Monthly Check-In")
    setup(ws, [14, 14, 14, 14, 14, 14, 16, 26, 26, 26])
    banner(ws, "MKB FINANCIAL GROUP · MONEY RESET PLANNER", "Monthly Check-In", "At the end of each month, write down where you landed. Small wins add up. Adjust instead of starting over.", 10)
    header(ws, 6, ["Month", "Income", "Spent", "Money left", "Saved", "Debt paid", "Debt balance at month end", "Biggest win", "What needs attention", "Next month's goal"])
    for i, m in enumerate(["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]):
        r = 7 + i
        calc(ws.cell(r, 1), m, None, True, align="left")
        for c in (2, 3, 5, 6, 7):
            inp(ws.cell(r, c), None, MONEY)
        calc(ws.cell(r, 4), f'=IF(AND(B{r}="",C{r}=""),"",B{r}-C{r})', MONEY)
        for c in (8, 9, 10):
            inp(ws.cell(r, c), None, align="left")
    label(ws["A19"], "YEAR", True)
    for c in "BCDEF":
        calc(ws[f"{c}19"], f"=SUM({c}7:{c}18)", MONEY, True)
    footer(ws, 21, 10)
    protect(ws)


def start_sheet(wb):
    ws = wb.active
    ws.title = "Start Here"
    setup(ws, [6, 96])
    banner(ws, "MKB FINANCIAL GROUP · MONEY RESET PLANNER", "The Money Reset Planner", "A complete system to plan every paycheck, pay off debt on a real date, and build savings on purpose.", 2)
    section(ws, 6, "HOW TO USE YOUR PLANNER", 2)
    steps = [
        "Income: enter each source of take-home pay and how often it comes.",
        "Monthly Budget: enter each bill's planned amount and due day. Track actual spending as the month goes. Mark big bills Split to share them across two checks.",
        "Paycheck Plan: enter your take-home per check, your first payday and how often you're paid (weekly, every 2 weeks, twice a month or monthly). Odd schedule? Pick My own dates and type each payday. Every check for the year is planned for you, in priority order.",
        "Debt Payoff: enter your debts. Choose Snowball or Avalanche and see your debt-free date and the interest you'll save.",
        "Savings Goals: give each goal a target and a date. The planner tells you what to save each month.",
        "Subscriptions: mark each one Keep, Cancel or Review. What you keep flows into your budget.",
        "Dashboard: your month at a glance, including your current paycheck and debt-free date.",
        "Monthly Check-In: at month end, record where you landed and set next month's goal.",
    ]
    for i, s in enumerate(steps):
        ws.cell(7 + i, 1, i + 1).font = font(11, True, GOLD_DK)
        label(ws.cell(7 + i, 2), s, wrap=True)
        ws.row_dimensions[7 + i].height = 32
    t = ws.cell(16, 2, "Gold boxes are yours to fill in. Everything else does the math for you. This isn't about being perfect: it's about giving every dollar a job.")
    t.font = font(10, False, GOLD_DK, True)
    t.alignment = Alignment(wrap_text=True)
    ws.row_dimensions[16].height = 30
    section(ws, 18, "STAY CONNECTED", 2)
    link(ws.cell(19, 2), FB_URL, "Follow Krystal Shanelle on Facebook: weekly money tips, tax reminders and business education")
    link(ws.cell(20, 2), TAX_URL, "Need your taxes done? Start your return with MKB Financial Group")
    link(ws.cell(21, 2), SITE_URL, "Bookkeeping and business services · mkbfinancialgroup.com")
    note = ws.cell(23, 2, "For budgeting and education only; not tax, legal or investment advice. For personal use; please don't resell or share. © MKB Financial Group")
    note.font = font(8, False, GRAY, True)
    protect(ws)


def build(path, sample=None):
    sample = sample or {}
    wb = Workbook()
    start_sheet(wb)
    income_sheet(wb, sample.get("income"))
    for ws in wb.worksheets:
        if ws.title == "Income":
            ws["A1"] = "MKB FINANCIAL GROUP · MONEY RESET PLANNER"
    _, rows, span, trange, tot = budget_sheet(wb, sample.get("bills"))
    _, summ, pcols = paycheck_sheet(wb, rows, sample.get("pay"))
    _, aval, snow, none = debt_sheet(wb, sample.get("debt"), summ, pcols)
    savings_sheet(wb, tot)
    subs_sheet(wb)
    checkin_sheet(wb)
    dashboard_sheet(wb, tot, trange, summ, pcols, aval, snow, none)
    # helper sheets last
    for n in ("calc_aval", "calc_snow", "calc_none", "calc_chart"):
        wb.move_sheet(n, offset=len(wb.sheetnames))
    wb.properties.creator = "MKB Financial Group"
    wb.properties.title = "MKB Money Reset Planner"
    wb.save(path)


if __name__ == "__main__":
    build(sys.argv[1])
