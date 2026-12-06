"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, BookOpen, CheckCircle2, Circle, ClipboardCopy, Inbox, Mail, Route, Send, Truck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { Checkbox, SelectField, TextArea, TextField } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { FilePicker } from "@/components/biz/BizDialogs";
import { matterCases, useExp } from "@/lib/store/exp-store";
import { RECORD_METHODS, type ExpCase, type ExpMatter, type RecordItem } from "@/lib/expunge/config";
import { DOC, hasRecord, neededRecords } from "@/lib/expunge/needed";
import { matterSteps, rightToReview, type Step } from "@/lib/expunge/process";
import { fmtDate } from "@/lib/format";

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const isDa = (docType: string) => docType.trim().toLowerCase() === DOC.da.toLowerCase();
export const PROCEDURE_HREF = "/services/record-expungement/procedure";

/** Where this client is in MKB's 8-step process, what's left on the current step, and the one-click actions for it. */
export function ProcessPanel({ m }: { m: ExpMatter }) {
  const exp = useExp();
  const cs = matterCases(exp, m.id);
  const steps = useMemo(() => matterSteps(m, cs, (id) => exp.jurisdictions.find((j) => j.id === id)), [m, cs, exp.jurisdictions]);
  const cur = steps.find((s) => s.state === "current");
  const [rtr, setRtr] = useState<null | "ordered" | "received">(null);
  const [byOffice, setByOffice] = useState(false);
  const [update, setUpdate] = useState<Step | null>(null);
  const r = rightToReview(m, cs.filter((c) => !c.draft));
  const can = exp.can.edit && exp.can.criminalHistory;
  const toast = useToast();
  return (
    <Card>
      <CardHeader icon={Route} title={cur ? `Step ${cur.n} of 8: ${cur.title}` : "All 8 steps done"} subtitle={cur ? cur.about : "Every case is closed."} action={<Button size="sm" variant="ghost" icon={BookOpen} href={PROCEDURE_HREF}>Staff procedure</Button>} />
      <ol className="flex gap-1 overflow-x-auto border-t border-line px-5 py-3 sm:px-6" aria-label="Process steps">
        {steps.map((s) => (
          <li key={s.n} className={`flex min-w-[7.5rem] flex-1 items-start gap-1.5 rounded-lg px-2 py-1.5 text-[12px] leading-tight ${s.state === "current" ? "bg-accent-soft text-accent-ink" : s.state === "done" ? "text-success-ink" : "text-muted"}`} aria-current={s.state === "current" ? "step" : undefined}>
            {s.state === "done" ? <CheckCircle2 size={14} className="mt-px shrink-0" /> : <Circle size={14} className="mt-px shrink-0" />}
            <span><span className="font-semibold">{s.n}.</span> {s.title}</span>
          </li>
        ))}
      </ol>
      {steps[0].stop ? <div className="flex items-start gap-2 border-t border-line bg-danger-soft/50 px-5 py-2.5 text-[13px] text-danger-ink sm:px-6"><AlertTriangle size={15} className="mt-0.5 shrink-0" />{steps[0].stop}</div> : null}
      {cur && (
        <div className="border-t border-line px-5 py-4 sm:px-6">
          {cur.left.length > 0 && <ul className="mb-3 space-y-1 text-[13.5px] text-ink-2">{cur.left.map((x) => <li key={x} className="flex items-start gap-2"><Circle size={8} className="mt-1.5 shrink-0 fill-current text-warning" />{x}</li>)}</ul>}
          <div className="flex flex-wrap gap-2">
            {cur.key === "order" && <Button size="sm" variant="primary" icon={Truck} disabled={!can} onClick={() => setRtr("ordered")}>Mark Right to Review ordered</Button>}
            {(cur.key === "enter" || cur.key === "order") && !r.received && <Button size="sm" variant={cur.key === "enter" ? "primary" : "secondary"} icon={Inbox} disabled={!can} onClick={() => setRtr("received")}>Mark Right to Review received</Button>}
            {r.received && cur.left.some((x) => x.startsWith("Attach the Right to Review")) && <Button size="sm" icon={Inbox} disabled={!can} onClick={() => { exp.markRtr(m.id, "received", r.received!.slice(0, 10)); toast("Right to Review attached to every case"); }}>Attach Right to Review to all cases</Button>}
            {(cur.key === "request" || cur.key === "update" || cur.key === "prefile") && <Button size="sm" variant={cur.key === "request" ? "primary" : "secondary"} icon={Mail} disabled={!can} onClick={() => setByOffice(true)}>Request by office</Button>}
            {cur.key === "prefile" && r.age != null && r.age > 60 && <Button size="sm" icon={Truck} disabled={!can} onClick={() => setRtr("ordered")}>Mark new Right to Review ordered</Button>}
            {cur.key === "prefile" && r.ordered && r.received && r.ordered > r.received && <Button size="sm" icon={Inbox} disabled={!can} onClick={() => setRtr("received")}>Mark new Right to Review received</Button>}
            <Button size="sm" icon={Send} disabled={!exp.can.edit} onClick={() => setUpdate(cur)}>Send client update</Button>
          </div>
          {(r.ordered || r.received) && <p className="mt-3 text-[12.5px] text-muted">Right to Review: {r.ordered ? `ordered ${fmtDate(`${r.ordered.slice(0, 10)}T12:00`)}` : "order date not recorded"}{r.received ? ` · received ${fmtDate(`${r.received.slice(0, 10)}T12:00`)}${r.age != null ? ` (${r.age} days ago)` : ""}` : ""}</p>}
        </div>
      )}
      {rtr && <RtrModal m={m} step={rtr} onClose={() => setRtr(null)} />}
      {byOffice && <ByOfficeModal m={m} cases={cs.filter((c) => !c.draft)} prefile={cur?.key === "prefile"} onClose={() => setByOffice(false)} />}
      {update && <UpdateModal m={m} step={update} onClose={() => setUpdate(null)} />}
    </Card>
  );
}

function RtrModal({ m, step, onClose }: { m: ExpMatter; step: "ordered" | "received"; onClose: () => void }) {
  const exp = useExp();
  const toast = useToast();
  const [date, setDate] = useState(today());
  const [files, setFiles] = useState<File[]>([]);
  return (
    <Modal open onClose={onClose} title={step === "ordered" ? "Right to Review ordered" : "Right to Review received"} description={step === "ordered" ? "From Louisiana State Police BCII. A follow-up isn't needed on every case — this is tracked once for the client." : "Attach the report. Every case's criminal history record is filled in from it, so it's never requested again."}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!date} onClick={() => { const f = files[0]; exp.markRtr(m.id, step, date, f ? { name: f.name, sizeKb: Math.max(1, Math.round(f.size / 1024)), file: f } as { name: string; sizeKb: number } : undefined); toast(step === "ordered" ? "Marked ordered" : "Marked received"); onClose(); }}>Save</Button></>}>
      <div className="space-y-4">
        <TextField id="rtr-date" label={step === "ordered" ? "Ordered on" : "Received on"} type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} />
        {step === "received" && <FilePicker files={files} setFiles={setFiles} label="Attach the Right to Review (restricted file)" multiple={false} />}
      </div>
    </Modal>
  );
}

type Row = { c: ExpCase; r: RecordItem };

/** Every record not yet requested, across all the client's cases, grouped by the office that holds it. */
function ByOfficeModal({ m, cases, prefile, onClose }: { m: ExpMatter; cases: ExpCase[]; prefile: boolean; onClose: () => void }) {
  const exp = useExp();
  const toast = useToast();
  const jur = (id: string) => exp.jurisdictions.find((j) => j.id === id);
  // Needed items not on a checklist yet (DA certification only once filing is next).
  const missing = cases.map((c) => ({ c, items: neededRecords(c, jur(c.jurisdictionId)).filter((n) => !hasRecord(c, n.docType) && !n.optional && (prefile || !isDa(n.docType))) })).filter((x) => x.items.length);
  const rows: Row[] = cases.flatMap((c) => c.records.filter((r) => r.status === "not_requested" && r.kind !== "criminal_history" && (prefile || !isDa(r.docType))).map((r) => ({ c, r })));
  const groups = [...rows.reduce((g, x) => g.set(x.r.custodianName || "", [...(g.get(x.r.custodianName || "") ?? []), x]), new Map<string, Row[]>())].sort((a, b) => (a[0] ? 0 : 1) - (b[0] ? 0 : 1) || a[0].localeCompare(b[0]));
  const held = prefile ? [] : cases.flatMap((c) => c.records.filter((r) => r.status === "not_requested" && isDa(r.docType)).map((r) => c.number));
  const [open, setOpen] = useState<string | null>(groups.find((g) => g[0])?.[0] ?? null);
  return (
    <Modal open onClose={onClose} size="lg" title="Request records by office" description="One request per office covers every case for this client. Copy the request letter, send it, then mark it requested — one follow-up goes on the calendar." footer={<Button onClick={onClose}>Done</Button>}>
      <div className="space-y-4">
        {missing.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning-soft/50 p-3 text-[13px] text-warning-ink">
            <span className="flex-1">{missing.reduce((n, x) => n + x.items.length, 0)} needed record(s) aren&rsquo;t on the case checklists yet ({missing.map((x) => x.c.number).join(", ")}).</span>
            <Button size="sm" variant="primary" onClick={() => { missing.forEach((x) => exp.addRecords(x.c.id, x.items.map((n) => ({ docType: n.docType, custodianId: n.custodian?.id, custodianName: n.custodian?.name, optional: n.optional })))); toast("Added to the checklists"); }}>Add them</Button>
          </div>
        )}
        {groups.length === 0 && !missing.length && <p className="rounded-xl border border-line p-6 text-center text-[13.5px] text-muted">Nothing left to request.</p>}
        {groups.map(([office, list]) => <OfficeGroup key={office || "none"} m={m} office={office} rows={list} open={open === office} toggle={() => setOpen(open === office ? null : office)} />)}
        {held.length > 0 && <p className="text-[12.5px] text-muted">The DA certification ({held.join(", ")}) isn&rsquo;t listed: it&rsquo;s requested just before filing (step 7).</p>}
      </div>
    </Modal>
  );
}

function OfficeGroup({ m, office, rows, open, toggle }: { m: ExpMatter; office: string; rows: Row[]; open: boolean; toggle: () => void }) {
  const exp = useExp();
  const toast = useToast();
  const [pick, setPick] = useState<Set<string>>(new Set(rows.map((x) => x.r.id)));
  const [method, setMethod] = useState<(typeof RECORD_METHODS)[number]>("Mail");
  const [date, setDate] = useState(today());
  const [fee, setFee] = useState("");
  const chosen = rows.filter((x) => pick.has(x.r.id));
  const name = [m.intake.first, m.intake.middle, m.intake.last].filter(Boolean).join(" ");
  const letter = () => [
    `Records request — ${office || "[office]"}`,
    "",
    `Requested for: ${name}${m.intake.aliases.length ? ` (also known as ${m.intake.aliases.join(", ")})` : ""}`,
    "Date of birth: [add]",
    "",
    "Please provide certified copies of the following:",
    ...chosen.map((x) => {
      const dk = x.c.dockets.map((d) => d.docketNumber).filter(Boolean);
      return `• ${x.r.docType} — ${dk.length ? `docket ${dk.join(", ")}` : "docket not known"}${x.c.arrestDate ? `, arrest ${fmtDate(`${x.c.arrestDate}T12:00`)}` : ""}${x.c.arrestNumber ? `, arrest no. ${x.c.arrestNumber}` : ""}${x.c.arrestingAgency ? ` (${x.c.arrestingAgency})` : ""}`;
    }),
    "",
    "Requested by MKB Financial Group on behalf of the client (authorization attached).",
  ].join("\n");
  return (
    <div className="rounded-xl border border-line">
      <button type="button" onClick={toggle} className="flex w-full items-center gap-3 px-4 py-3 text-left" aria-expanded={open}>
        <span className="flex-1 text-[14px] font-semibold text-ink">{office || "Office not set"}</span>
        <Badge tone={office ? "info" : "warning"}>{rows.length} record{rows.length > 1 ? "s" : ""}</Badge>
      </button>
      {open && (
        <div className="space-y-3 border-t border-line px-4 py-3">
          {!office && <p className="text-[12.5px] text-warning-ink">Set the office on these records (click the record on its case&rsquo;s Records tab) so they group with the right request.</p>}
          <div className="space-y-1.5">{rows.map((x) => <Checkbox key={x.r.id} label={`${x.r.docType} — ${x.c.number}`} hint={x.c.dockets.map((d) => d.docketNumber).filter(Boolean).join(", ") || undefined} checked={pick.has(x.r.id)} onChange={(e) => { const n = new Set(pick); if (e.target.checked) n.add(x.r.id); else n.delete(x.r.id); setPick(n); }} />)}</div>
          {office && (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <SelectField id={`bo-m-${office}`} label="Method" value={method} onChange={(e) => setMethod(e.target.value as typeof method)} options={RECORD_METHODS.map((x) => [x, x])} />
                <TextField id={`bo-d-${office}`} label="Requested on" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} />
                <TextField id={`bo-f-${office}`} label="Fee paid (total)" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value.replace(/[^\d.]/g, ""))} />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" icon={ClipboardCopy} disabled={!chosen.length} onClick={async () => { try { await navigator.clipboard.writeText(letter()); toast("Request letter copied"); } catch { toast("Couldn't copy — select the text and copy it"); } }}>Copy request letter</Button>
                <Button size="sm" variant="primary" disabled={!chosen.length || !date} onClick={() => { const custodianId = chosen.find((x) => x.r.custodianId)?.r.custodianId; exp.requestRecords(chosen.map((x) => ({ caseId: x.c.id, recId: x.r.id })), { custodianId, custodianName: office, method, fee: fee ? Number(fee) : undefined, requestedAt: date }); toast(`${chosen.length} record${chosen.length > 1 ? "s" : ""} marked requested from ${office}`); }}>Mark {chosen.length} requested</Button>
              </div>
              <details className="text-[12.5px] text-muted"><summary className="cursor-pointer">Preview the letter</summary><pre className="mt-2 whitespace-pre-wrap rounded-lg bg-surface-2 p-3 font-sans text-[12.5px] text-ink-2">{letter()}</pre></details>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function UpdateModal({ m, step, onClose }: { m: ExpMatter; step: Step; onClose: () => void }) {
  const exp = useExp();
  const toast = useToast();
  const [body, setBody] = useState(`Hi ${m.intake.first || "there"}, ${step.clientUpdate.charAt(0).toLowerCase()}${step.clientUpdate.slice(1)}`);
  return (
    <Modal open onClose={onClose} title="Send the client an update" description="Goes to the client's portal Messages. Plain language only — no charges, case details or eligibility opinions." footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon={Send} disabled={body.trim().length < 10} onClick={() => { exp.messageClient(m.id, body.trim()); toast("Update sent to the client"); onClose(); }}>Send</Button></>}>
      <TextArea id="cu-body" label={`Step ${step.n}: ${step.title}`} rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
    </Modal>
  );
}
