# MKB Money Reset products

- `MKB-Money-Reset-Calculator-FREE.xlsx`: free lead magnet (Income, Bills & Expenses, Next Paycheck Plan, Money Snapshot).
- `MKB-Money-Reset-Planner.xlsx`: the $24 planner (year-long Paycheck Plan, Debt Payoff with Snowball/Avalanche, Savings Goals, Subscriptions, Dashboard, Monthly Check-In).

Rebuild: `cd products/money-reset && python3 -c "import free; free.build('MKB-Money-Reset-Calculator-FREE.xlsx')" && python3 -c "import paid; paid.build('MKB-Money-Reset-Planner.xlsx')"` (needs openpyxl).
The files open in Google Sheets (File → Import, or upload to Drive and open with Sheets) and in Excel.
