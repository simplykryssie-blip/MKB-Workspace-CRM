"""Shared styling + helpers for the MKB Money Reset workbooks (openpyxl)."""
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side, Protection
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.utils import get_column_letter as L

BLACK, GOLD, GOLD_DK, INPUT, PAPER, LINE, GRAY = "111111", "D4AF37", "8A6A1F", "FBF6E8", "F6F6F4", "E3E3DF", "5E5E5E"
GREEN, ORANGE = "1E6B45", "9A4A12"
FB_URL = "https://www.facebook.com/share/1MTaUGxun5/"
SITE_URL = "https://www.mkbfinancialgroup.com"
TAX_URL = "https://www.mkbfinancialgroup.com/f/start-tax-prep"
PLANNER_URL = "https://www.mkbfinancialgroup.com/shop/money-reset-planner"

MONEY = '"$"#,##0.00;[Red]-"$"#,##0.00'
MONEY0 = '"$"#,##0;[Red]-"$"#,##0'
DATE = "mmm d, yyyy"
SHORT = "mmm d"
PCT = "0%"
FONT = "Arial"

fill = lambda c: PatternFill("solid", start_color=c, end_color=c)
thin = Side(style="thin", color=LINE)
BOX = Border(left=thin, right=thin, top=thin, bottom=thin)
BOTTOM = Border(bottom=thin)


def font(size=10, bold=False, color="161616", italic=False, underline=None):
    return Font(name=FONT, size=size, bold=bold, color=color, italic=italic, underline=underline)


def setup(ws, widths, tab=None):
    ws.sheet_view.showGridLines = False
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[L(i)].width = w
    if tab:
        ws.sheet_properties.tabColor = tab


def banner(ws, eyebrow, title, subtitle, cols):
    """Black brand header (rows 1-2), gold rule (row 3), subtitle (row 4)."""
    last = L(cols)
    for r in (1, 2):
        for c in range(1, cols + 1):
            ws.cell(r, c).fill = fill(BLACK)
    for c in range(1, cols + 1):
        ws.cell(3, c).fill = fill(GOLD)
    ws.row_dimensions[1].height = 24
    ws.row_dimensions[2].height = 38
    ws.row_dimensions[3].height = 4
    ws["A1"] = eyebrow
    ws["A1"].font = font(9, True, GOLD)
    ws["A1"].alignment = Alignment(vertical="bottom", indent=1)
    ws["A2"] = title
    ws["A2"].font = Font(name="Georgia", size=20, bold=True, color="FFFFFF")
    ws["A2"].alignment = Alignment(vertical="center", indent=1)
    ws["A4"] = subtitle
    ws["A4"].font = font(10, False, GRAY, italic=True)
    ws.merge_cells(f"A4:{last}4")
    ws["A4"].alignment = Alignment(wrap_text=True, vertical="top", indent=1)
    ws.row_dimensions[4].height = 30


def section(ws, row, text, cols, start=1):
    for c in range(start, start + cols):
        ws.cell(row, c).fill = fill(BLACK)
    cell = ws.cell(row, start, text)
    cell.font = font(10, True, GOLD)
    cell.alignment = Alignment(vertical="center", indent=1)
    ws.row_dimensions[row].height = 20


def header(ws, row, labels, start=1):
    for i, t in enumerate(labels):
        c = ws.cell(row, start + i, t)
        c.font = font(9, True, "3A3A3A")
        c.fill = fill("ECECE9")
        c.border = BOX
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[row].height = 30


def inp(cell, value=None, fmt=None, align="right"):
    """An input cell: light gold, unlocked."""
    if value is not None:
        cell.value = value
    cell.fill = fill(INPUT)
    cell.border = BOX
    cell.font = font(10, False, "111111")
    cell.protection = Protection(locked=False)
    cell.alignment = Alignment(horizontal=align, vertical="center")
    if fmt:
        cell.number_format = fmt
    return cell


def calc(cell, value, fmt=None, bold=False, color="161616", align="right", size=10):
    cell.value = value
    cell.border = BOX
    cell.font = font(size, bold, color)
    cell.alignment = Alignment(horizontal=align, vertical="center", wrap_text=align == "left")
    if fmt:
        cell.number_format = fmt
    return cell


def label(cell, text, bold=False, color="161616", size=10, wrap=False, indent=0, italic=False):
    cell.value = text
    cell.font = font(size, bold, color, italic)
    cell.alignment = Alignment(vertical="center", wrap_text=wrap, indent=indent)
    return cell


def link(cell, url, text, size=10, bold=True, color=BLACK):
    cell.value = f'=HYPERLINK("{url}","{text}")'
    cell.font = font(size, bold, color, underline="single")
    cell.alignment = Alignment(vertical="center", indent=1)
    return cell


def dropdown(ws, rng, options, prompt=None):
    dv = DataValidation(type="list", formula1='"' + ",".join(options) + '"', allow_blank=True)
    if prompt:
        dv.promptTitle, dv.prompt, dv.showInputMessage = "Choose one", prompt, True
    ws.add_data_validation(dv)
    dv.add(rng)


def whole(ws, rng, lo, hi, prompt):
    dv = DataValidation(type="whole", operator="between", formula1=str(lo), formula2=str(hi), allow_blank=True)
    dv.promptTitle, dv.prompt, dv.showInputMessage = "Due day", prompt, True
    dv.errorTitle, dv.error, dv.showErrorMessage = "Due day", f"Enter a day from {lo} to {hi}, or leave it blank.", True
    ws.add_data_validation(dv)
    dv.add(rng)


def protect(ws):
    ws.protection.sheet = True
    ws.protection.formatCells = False
    ws.protection.formatColumns = False
    ws.protection.formatRows = False


def footer(ws, row, cols):
    for c in range(1, cols + 1):
        ws.cell(row, c).fill = fill(BLACK)
    link(ws.cell(row, 1), FB_URL, "Follow Krystal Shanelle on Facebook for weekly money tips", 10, True, GOLD)
    ws.row_dimensions[row].height = 22
    for c in range(1, cols + 1):
        ws.cell(row + 1, c).fill = fill(BLACK)
    link(ws.cell(row + 1, 1), SITE_URL, "Need help with your taxes? Book with MKB Financial Group · mkbfinancialgroup.com", 10, False, "FFFFFF")
    ws.row_dimensions[row + 1].height = 22


# Bills in priority order: (priority, category, expense, split by default)
CATS = [
    (1, "Housing", ["Rent / mortgage", "Homeowners / renters insurance", "Property taxes / HOA", "Repairs / maintenance"]),
    (2, "Utilities", ["Electric", "Water", "Gas (home)", "Internet", "Cell phone"]),
    (3, "Transportation", ["Car payment", "Car insurance", "Gas / fuel", "Maintenance / registration", "Public transportation / rideshare"]),
    (4, "Food", ["Groceries", "Household supplies"]),
    (5, "Family & childcare", ["Childcare", "Child support", "School / activities", "Other family expenses"]),
    (6, "Debt minimums", ["Credit cards", "Personal loans", "Student loans", "Medical debt", "Buy Now Pay Later", "Other debt"]),
    (7, "Savings", ["Emergency fund", "Other savings"]),
    (8, "Personal & lifestyle", ["Restaurants / takeout", "Hair / beauty", "Clothing", "Entertainment", "Shopping", "Subscriptions", "Other personal spending"]),
]
SPLIT_DEFAULT = {"Rent / mortgage"}
FREQS = ["Weekly", "Every 2 weeks", "Twice a month", "Monthly"]


def checks_per_year(ref):
    return f'IF({ref}="Weekly",52,IF({ref}="Twice a month",24,IF({ref}="Monthly",12,26)))'


def next_payday(date_ref, freq_ref):
    return f'IF({freq_ref}="Weekly",{date_ref}+7,IF({freq_ref}="Twice a month",{date_ref}+15,IF({freq_ref}="Monthly",EDATE({date_ref},1),{date_ref}+14)))'


def next_due(day_ref, x):
    """First date on/after x that falls on day-of-month day_ref (short months use their last day)."""
    a = f"DATE(YEAR({x}),MONTH({x}),MIN({day_ref},DAY(EOMONTH({x},0))))"
    b = f"DATE(YEAR({x}),MONTH({x})+1,MIN({day_ref},DAY(EOMONTH({x},1))))"
    return f"IF({a}>={x},{a},{b})"


def monthly_from(amount, freq):
    return f'IF({amount}="",0,IF({freq}="Weekly",{amount}*52/12,IF({freq}="Every 2 weeks",{amount}*26/12,IF({freq}="Twice a month",{amount}*2,{amount}))))'
