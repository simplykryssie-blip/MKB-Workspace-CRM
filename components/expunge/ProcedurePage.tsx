"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Breadcrumbs } from "@/components/ui/PageHeader";
import { STEP_DEFS } from "@/lib/expunge/process";

const RULES = [
  "Enter cases only from the Right to Review — never from the client's memory.",
  "If a record doesn't say how a charge ended, the disposition is Unknown. Never guess; Unknown is a complete, honest entry.",
  "Send one request per office (Request by office on the matter), not one per case.",
  "The only repeat request should be one the minutes call for (e.g. an Art. 893 set-aside order).",
  "The DA certification is requested last, just before filing.",
  "Check the Right to Review's age before filing — over 60 days, order a fresh one.",
  "Client updates are plain language: no charges, case details or eligibility opinions.",
];

/** MKB's expungement procedure for staff — the same 8 steps the matter page tracks. */
export function ProcedurePage() {
  return (
    <>
      <Breadcrumbs crumbs={[{ label: "Expungement Relief", href: "/services/record-expungement" }, { label: "Staff procedure" }]} />
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-[26px] font-bold tracking-tight text-ink">Expungement procedure — one client, eight steps</h1>
          <p className="mt-1 max-w-[68ch] text-[14px] text-muted">Every matter page shows which step the client is on and what&rsquo;s left. Work the steps in order so nothing is skipped, nothing is requested twice, and the system never works from half information.</p>
        </div>
        <Button size="sm" icon={Printer} onClick={() => window.print()}>Print</Button>
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <ol className="space-y-3">
          {STEP_DEFS.map((s) => (
            <li key={s.n}>
              <Card className="p-5">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-[22px] font-bold tabular-nums text-accent">{s.n}</span>
                  <h2 className="flex-1 text-[16px] font-semibold text-ink">{s.title}</h2>
                  <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[12px] font-medium text-ink-2">{s.who}</span>
                </div>
                <p className="mt-2 text-[14px] text-ink-2">{s.about}</p>
                <p className="mt-2 border-t border-line pt-2 text-[12.5px] text-muted"><span className="font-semibold text-ink-2">Client update:</span> {s.clientUpdate}</p>
              </Card>
            </li>
          ))}
        </ol>
        <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Card className="p-5">
            <h2 className="text-[15px] font-semibold text-ink">House rules</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[13.5px] text-ink-2">{RULES.map((r) => <li key={r}>{r}</li>)}</ul>
          </Card>
          <Card className="p-5 text-[13px] text-muted">
            <h2 className="text-[15px] font-semibold text-ink">Louisiana fees (per arrest)</h2>
            <p className="mt-1">$250 State Police · up to $200 Clerk · $50 DA · $50 sheriff / arresting agency — up to $550. Waivable for arrests without a conviction with the DA&rsquo;s certification. Confirm against the verified rules in Jurisdictions.</p>
            <p className="mt-2">A planning aid, not legal advice.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
