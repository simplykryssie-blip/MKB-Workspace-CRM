"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, BookOpen, FileSignature, CheckCircle2, Circle, ClipboardCopy, Inbox, Mail, Route, Send, Truck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { Checkbox, SelectField, TextArea, TextField } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { FilePicker } from "@/components/biz/BizDialogs";
import { matterCases, useExp } from "@/lib/store/exp-store";
import { RECORD_METHODS, type ExpCase, type ExpMatter, type RecordItem } from "@/lib/expunge/config";
import { DOC, hasRecord, neededRecords, notNeeded, officeFor } from "@/lib/expunge/needed";
import { matterSteps, releaseStatus, rightToReview, type Step } from "@/lib/expunge/process";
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
  const [paper, setPaper] = useState(false);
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
            {!releaseStatus(m).ok && <><Button size="sm" variant={cur.key === "intake" ? "primary" : "secondary"} icon={FileSignature} href={`/clients/${m.clientId}#signatures`}>Send records release to sign</Button><Button size="sm" disabled={!can} onClick={() => setPaper(true)}>Signed on paper</Button></>}
            {cur.key === "order" && <Button size="sm" variant="primary" icon={Truck} disabled={!can} onClick={() => setRtr("ordered")}>Mark Right to Review ordered</Button>}
            {(cur.key === "enter" || cur.key === "order") && !r.received && <Button size="sm" variant={cur.key === "enter" ? "primary" : "secondary"} icon={Inbox} disabled={!can} onClick={() => setRtr("received")}>Mark Right to Review received</Button>}
            {r.received && cur.left.some((x) => x.startsWith("Attach the Right to Review")) && <Button size="sm" icon={Inbox} disabled={!can} onClick={() => { exp.markRtr(m.id, "received", r.received!.slice(0, 10)); toast("Right to Review attached to every case"); }}>Attach Right to Review to all cases</Button>}
            {(cur.key === "request" || cur.key === "update" || cur.key === "prefile" || (cur.key === "intake" && cs.some((c) => !c.draft))) && <Button size="sm" variant={cur.key === "request" ? "primary" : "secondary"} icon={Mail} disabled={!can} onClick={() => setByOffice(true)}>Request by office</Button>}
            {cur.key === "prefile" && r.age != null && r.age > 60 && <Button size="sm" icon={Truck} disabled={!can} onClick={() => setRtr("ordered")}>Mark new Right to Review ordered</Button>}
            {cur.key === "prefile" && r.ordered && r.received && r.ordered > r.received && <Button size="sm" icon={Inbox} disabled={!can} onClick={() => setRtr("received")}>Mark new Right to Review received</Button>}
            <Button size="sm" icon={Send} disabled={!exp.can.edit} onClick={() => setUpdate(cur)}>Send client update</Button>
          </div>
          <ReleaseLine m={m} />
          {(r.ordered || r.received) && <p className="mt-1 text-[12.5px] text-muted">Right to Review: {r.ordered ? `ordered ${fmtDate(`${r.ordered.slice(0, 10)}T12:00`)}` : "order date not recorded"}{r.received ? ` · received ${fmtDate(`${r.received.slice(0, 10)}T12:00`)}${r.age != null ? ` (${r.age} days ago)` : ""}` : ""}</p>}
        </div>
      )}
      {rtr && <RtrModal m={m} step={rtr} onClose={() => setRtr(null)} />}
      {byOffice && <ByOfficeModal m={m} cases={cs.filter((c) => !c.draft)} prefile={cur?.key === "prefile"} onClose={() => setByOffice(false)} />}
      {update && <UpdateModal m={m} step={update} onClose={() => setUpdate(null)} />}
      {paper && <PaperReleaseModal m={m} onClose={() => setPaper(false)} />}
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

type Row = { c: ExpCase; r: RecordItem; office: string; officeId?: string };
const shortNo = (c: ExpCase) => c.number.replace(/^.*-(C\d+x*)$/, "$1");
const dockets = (c: ExpCase) => c.dockets.map((d) => d.docketNumber).filter(Boolean).join(", ");

/**
 * Everything still to request for this client, as one short list per office. Offices are filled in automatically
 * from the jurisdiction's custodians; items the court minutes cover (or the case doesn't need) are left off.
 */
function ByOfficeModal({ m, cases, prefile, onClose }: { m: ExpMatter; cases: ExpCase[]; prefile: boolean; onClose: () => void }) {
  const exp = useExp();
  const toast = useToast();
  const jur = (id: string) => exp.jurisdictions.find((j) => j.id === id);
  const keep = (docType: string) => prefile || !isDa(docType);
  // Anything the cases need that isn't on a checklist yet is added straight away — nothing to decide.
  const [added, setAdded] = useState(0);
  useEffect(() => {
    if (!exp.can.edit) return;
    let n = 0;
    for (const c of cases) {
      const items = neededRecords(c, jur(c.jurisdictionId)).filter((x) => !hasRecord(c, x.docType) && !x.optional && keep(x.docType));
      if (items.length) { exp.addRecords(c.id, items.map((x) => ({ docType: x.docType, custodianId: x.custodian?.id, custodianName: x.custodian?.name }))); n += items.length; }
    }
    setAdded(n);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const skip = new Set(cases.flatMap((c) => notNeeded(c, neededRecords(c, jur(c.jurisdictionId))).map((r) => r.id)));
  const open = cases.flatMap((c) => c.records.filter((r) => r.status === "not_requested" && r.kind !== "criminal_history" && keep(r.docType)).map((r) => ({ c, r })));
  const rows: Row[] = open.filter((x) => !skip.has(x.r.id)).map(({ c, r }) => { const o = r.custodianName ? { id: r.custodianId, name: r.custodianName } : officeFor(c, jur(c.jurisdictionId), r.docType); return { c, r, office: o?.name ?? "", officeId: o?.id }; });
  const skipped = open.filter((x) => skip.has(x.r.id));
  const groups = [...rows.reduce((g, x) => g.set(x.office, [...(g.get(x.office) ?? []), x]), new Map<string, Row[]>())].sort((a, b) => (a[0] ? 0 : 1) - (b[0] ? 0 : 1) || a[0].localeCompare(b[0]));
  const held = prefile ? [] : cases.filter((c) => c.records.some((r) => r.status === "not_requested" && isDa(r.docType))).map(shortNo);
  return (
    <Modal open onClose={onClose} size="lg" title={groups.length ? `${groups.length} request${groups.length > 1 ? "s" : ""} to send` : "Nothing left to request"} description="One request per office covers all of this client's cases. For each office: copy the letter, send it, then click Mark requested." footer={<Button onClick={onClose}>Done</Button>}>
      <div className="space-y-3">
        {!releaseStatus(m).ok && groups.length > 0 && <div className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning-soft/60 px-4 py-3 text-[13px] text-warning-ink"><AlertTriangle size={15} className="mt-0.5 shrink-0" /><span>{releaseStatus(m).expired ? "The client's records release has expired." : "The client hasn't signed the records release yet."} Offices usually won&rsquo;t release records without it. Send it from the client&rsquo;s <a className="font-semibold underline" href={`/clients/${m.clientId}#signatures`}>Signatures tab</a> first — or, if you have the office&rsquo;s own signed form, tick the box on that office.</span></div>}
        {added > 0 && <p className="text-[12.5px] text-muted">Added {added} record{added > 1 ? "s" : ""} the cases need to their checklists.</p>}
        {groups.map(([office, list], i) => <OfficeGroup key={office || "none"} n={i + 1} m={m} office={office} rows={list} />)}
        {skipped.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-surface-2 px-4 py-3 text-[12.5px] text-muted">
            <span className="flex-1">{skipped.length} checklist item{skipped.length > 1 ? "s" : ""} left off: the court minutes cover {skipped.length > 1 ? "them" : "it"} (final disposition, judgment, sentence), or the case doesn&rsquo;t need {skipped.length > 1 ? "them" : "it"}.</span>
            {exp.can.edit && <Button size="sm" variant="ghost" onClick={() => { skipped.forEach((x) => exp.removeRecord(x.c.id, x.r.id)); toast("Removed from the checklists"); }}>Remove them</Button>}
          </div>
        )}
        {held.length > 0 && <p className="text-[12.5px] text-muted">The DA certification ({held.join(", ")}) is requested later, just before filing.</p>}
      </div>
    </Modal>
  );
}

function OfficeGroup({ n, m, office, rows }: { n: number; m: ExpMatter; office: string; rows: Row[] }) {
  const exp = useExp();
  const toast = useToast();
  const [pick, setPick] = useState<Set<string>>(new Set(rows.map((x) => x.r.id)));
  const [method, setMethod] = useState<(typeof RECORD_METHODS)[number]>("Mail");
  const [date, setDate] = useState(today());
  const [fee, setFee] = useState("");
  const [ownForm, setOwnForm] = useState(false);
  const rel = releaseStatus(m);
  const authorized = rel.ok || ownForm;
  const chosen = rows.filter((x) => pick.has(x.r.id));
  const byType = [...chosen.reduce((g, x) => g.set(x.r.docType, [...(g.get(x.r.docType) ?? []), x.c]), new Map<string, ExpCase[]>())];
  const custodians = [...new Map(rows.flatMap((x) => exp.jurisdictions.find((j) => j.id === x.c.jurisdictionId)?.custodians ?? []).map((cu) => [cu.id, cu])).values()];
  const name = [m.intake.first, m.intake.middle, m.intake.last].filter(Boolean).join(" ");
  const letter = () => [
    `Records request — ${office}`,
    "",
    `Requested for: ${name}${m.intake.aliases.length ? ` (also known as ${m.intake.aliases.join(", ")})` : ""}`,
    "Date of birth: [add]",
    "",
    "Please provide certified copies of the following:",
    ...chosen.map((x) => `• ${x.r.docType} — ${dockets(x.c) ? `docket ${dockets(x.c)}` : "docket not known"}${x.c.arrestDate ? `, arrest ${fmtDate(`${x.c.arrestDate}T12:00`)}` : ""}${x.c.arrestNumber ? `, arrest no. ${x.c.arrestNumber}` : ""}${x.c.arrestingAgency ? ` (${x.c.arrestingAgency})` : ""}`),
    "",
    rel.ok ? `Requested by MKB Financial Group on behalf of the client. The client's signed authorization (dated ${fmtDate(`${rel.signedAt}T12:00`)}) is attached.` : "Requested by MKB Financial Group on behalf of the client. The client's signed authorization is attached.",
  ].join("\n");
  return (
    <div className="rounded-xl border border-line">
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent-soft text-[12px] font-bold text-accent-ink">{n}</span>
        <span className="flex-1 text-[14.5px] font-semibold text-ink">{office || "Which office has these?"}</span>
      </div>
      <div className="space-y-3 px-4 py-3">
        <ul className="space-y-1 text-[13.5px] text-ink-2">
          {byType.map(([doc, cs]) => <li key={doc}><span className="font-medium text-ink">{doc}</span> <span className="text-muted">— {cs.map((c) => `${shortNo(c)}${dockets(c) ? ` (${dockets(c)})` : ""}`).join(", ")}</span></li>)}
        </ul>
        {!office ? (
          <SelectField id={`bo-office-${n}`} label="Pick the office, and these join its request" value="" onChange={(e) => { const cu = custodians.find((x) => x.id === e.target.value); if (!cu) return; rows.forEach((x) => exp.setRecordCustodian(x.c.id, x.r.id, { custodianId: cu.id, custodianName: cu.name })); toast(`Set to ${cu.name}`); }} options={[["", "Choose…"], ...custodians.map((cu) => [cu.id, cu.name] as [string, string])]} />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <SelectField id={`bo-m-${n}`} label="Sent by" value={method} onChange={(e) => setMethod(e.target.value as typeof method)} options={RECORD_METHODS.map((x) => [x, x])} />
              <TextField id={`bo-d-${n}`} label="Sent on" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} />
              <TextField id={`bo-f-${n}`} label="Fee paid (optional)" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value.replace(/[^\d.]/g, ""))} />
            </div>
            {!rel.ok && <Checkbox label="I have the client's signed authorization for this office" hint="For example, the office's own release form, signed by the client" checked={ownForm} onChange={(e) => setOwnForm(e.target.checked)} />}
            {rel.ok && <p className="text-[12.5px] text-muted">Attach the signed records release (in the client&rsquo;s Documents) to this request.</p>}
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" icon={ClipboardCopy} disabled={!chosen.length} onClick={async () => { try { await navigator.clipboard.writeText(letter()); toast("Request letter copied"); } catch { toast("Couldn't copy — open Preview the letter and copy it"); } }}>Copy request letter</Button>
              <Button size="sm" variant="primary" disabled={!chosen.length || !date || !authorized} title={authorized ? undefined : "Needs the client's signed authorization"} onClick={() => { exp.requestRecords(chosen.map((x) => ({ caseId: x.c.id, recId: x.r.id })), { custodianId: chosen.find((x) => x.officeId)?.officeId, custodianName: office, method, fee: fee ? Number(fee) : undefined, requestedAt: date }); toast(`Marked requested from ${office}`); }}>Mark requested</Button>
            </div>
            <details className="text-[12.5px] text-muted">
              <summary className="cursor-pointer">Preview the letter · change what&rsquo;s included</summary>
              <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-surface-2 p-3 font-sans text-[12.5px] text-ink-2">{letter()}</pre>
              <div className="mt-2 space-y-1.5">{rows.map((x) => <Checkbox key={x.r.id} label={`${x.r.docType} — ${shortNo(x.c)}`} hint={dockets(x.c) || undefined} checked={pick.has(x.r.id)} onChange={(e) => { const s2 = new Set(pick); if (e.target.checked) s2.add(x.r.id); else s2.delete(x.r.id); setPick(s2); }} />)}</div>
            </details>
          </>
        )}
      </div>
    </div>
  );
}

function ReleaseLine({ m }: { m: ExpMatter }) {
  const r = releaseStatus(m);
  if (!m.release) return <p className="mt-3 text-[12.5px] font-medium text-warning-ink">Records release: not signed</p>;
  return <p className={`mt-3 text-[12.5px] ${r.ok ? "text-muted" : "font-medium text-warning-ink"}`}>Records release: signed {fmtDate(`${r.signedAt}T12:00`)}{m.release.method === "paper" ? " (paper)" : " (online)"} · {r.ok ? `valid until ${fmtDate(`${r.expiresOn}T12:00`)}` : "expired — get a new one signed"}</p>;
}

function PaperReleaseModal({ m, onClose }: { m: ExpMatter; onClose: () => void }) {
  const exp = useExp();
  const toast = useToast();
  const [date, setDate] = useState(today());
  const [files, setFiles] = useState<File[]>([]);
  return (
    <Modal open onClose={onClose} title="Records release signed on paper" description="Upload the signed Authorization to Request and Release Records. It's valid for one year from the date the client signed."
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!date || !files.length} onClick={() => { const f = files[0]; exp.recordRelease(m.id, { signedAt: date, method: "paper", file: { name: f.name, sizeKb: Math.max(1, Math.round(f.size / 1024)), file: f } as { name: string; sizeKb: number } }); toast("Records release recorded"); onClose(); }}>Save</Button></>}>
      <div className="space-y-4">
        <TextField id="rel-date" label="Signed on" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} />
        <FilePicker files={files} setFiles={setFiles} label="Signed release (required)" multiple={false} required />
      </div>
    </Modal>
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
