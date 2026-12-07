/**
 * MKB's 8-step expungement process for one client (matter), worked out from what's on the matter and its cases.
 * Pure functions — the matter page shows where the client is, what's left on the current step, and a
 * plain-language update staff can send the client. Facts only: it never decides eligibility.
 */
import type { ExpCase, ExpMatter, Jurisdiction, RecordItem } from "./config";
import { DOC, hasRecord, neededRecords, notNeeded, officeFor } from "./needed";
import { historyAge } from "./la-eligibility";

export type StepState = "done" | "current" | "todo";
export type Step = {
  n: number;
  key: "intake" | "order" | "enter" | "request" | "update" | "review" | "prefile" | "file";
  title: string;
  who: "Client" | "Staff" | "Staff → client";
  /** What the step is, for the procedure page. */
  about: string;
  /** What's still left on this step (empty when done). */
  left: string[];
  /** A problem that should stop the work (e.g. a pending charge). */
  stop?: string;
  state: StepState;
  /** Message staff can send the client when this step starts. */
  clientUpdate: string;
};

export const STEP_DEFS: Omit<Step, "left" | "state" | "stop">[] = [
  { n: 1, key: "intake", title: "Intake", who: "Client", about: "Collect ID, full legal name and every other name used, date of birth, every arrest the client remembers (even unsure), any pending charges, and whether they're on probation or parole. Get the signed engagement letter and payment. Stop if a charge is pending — Louisiana won't expunge while anything is open.", clientUpdate: "Thanks for choosing MKB. To get started, please finish your intake in the portal and have ready: a photo ID, every name you've used, and any arrests you remember (even if you're not sure of the details)." },
  { n: 2, key: "order", title: "Order the Right to Review", who: "Staff", about: "Order the client's Right to Review (criminal history) from Louisiana State Police BCII. Don't enter cases from the client's memory — wait for the report.", clientUpdate: "We've ordered your official criminal history (the \"Right to Review\") from Louisiana State Police. It usually takes a few weeks. We'll let you know as soon as it arrives — nothing is needed from you right now." },
  { n: 3, key: "enter", title: "Enter the cases from the Right to Review", who: "Staff", about: "One case per arrest: arrest date, agency and the charges exactly as the report lists them. If the report doesn't show how a charge ended, set it to Unknown — never guess. Classification only if the statute makes it obvious; otherwise To be confirmed.", clientUpdate: "Your criminal history report has arrived. We're going through it now and setting up each arrest so we can request the court records for it." },
  { n: 4, key: "request", title: "One round of record requests", who: "Staff", about: "Add what each case needs to its checklist, then send one request per office: one to the Clerk listing every docket, one to each arresting agency, and one to Probation & Parole if there was supervision. Use Request by office.", clientUpdate: "We've requested your court minutes and arrest records from the clerk and the arresting agencies. Offices usually take 2–6 weeks to respond. We'll follow up with them for you." },
  { n: 5, key: "update", title: "Records in — update the cases", who: "Staff", about: "From the minutes, fill in each charge's disposition, classification and completed date. The needs list updates itself; a second request happens only if the minutes reveal something new (e.g. an Art. 893 set-aside order).", clientUpdate: "Your court records are coming in. We're reviewing each one and matching it to your cases." },
  { n: 6, key: "review", title: "Review and plan with the client", who: "Staff → client", about: "Read the suggested route on each case's Screening tab, record the review, and sort the arrests into \"can file now\" and \"wait until [date]\". Tell the client the plan and the cost (up to $550 per arrest in government fees; waivable for arrests without a conviction with the DA's certification).", clientUpdate: "We've finished reviewing your records. We'd like to go over your plan with you: which arrests can be filed now, which have a waiting period, and the costs. Please reply here or call us to set up a time." },
  { n: 7, key: "prefile", title: "Just before filing", who: "Staff", about: "Request the District Attorney's certification (convictions, and for the fee waiver). Check the Right to Review's age — reorder it if it's more than 60 days old.", clientUpdate: "We're getting your paperwork ready to file. We've asked the District Attorney's office for the certification the court needs." },
  { n: 8, key: "file", title: "File, serve and wait", who: "Staff", about: "File the motion with the Clerk; serve the DA, the arresting agency and State Police. Wait out the 60-day objection period, get the signed order, and send certified copies to the agencies. Then tell the client it's done.", clientUpdate: "Your expungement has been filed with the court. The agencies have about 60 days to respond. We'll update you as soon as we hear back." },
];

const OPEN = (r: RecordItem) => r.status === "not_requested";
const isDa = (r: { docType: string }) => r.docType.trim().toLowerCase() === DOC.da.toLowerCase();
const isHold = (d: string) => /\b(detainer|hold)\b/i.test(d);
const closed = (c: ExpCase) => ["Completed", "Denied", "Withdrawn"].includes(c.status);
const days = (iso: string) => Math.floor((Date.now() - new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso).getTime()) / 864e5);

/** The client's Right to Review: ordered / received on the matter, or the criminal history record on any case. */
export function rightToReview(m: ExpMatter, cases: ExpCase[]) {
  const recs = cases.flatMap((c) => c.records.filter((r) => r.kind === "criminal_history"));
  const ordered = m.rtr?.orderedAt ?? recs.map((r) => r.requestedAt).filter(Boolean).sort()[0];
  const received = [m.rtr?.receivedAt, ...recs.map((r) => r.receivedAt)].filter(Boolean).sort().pop();
  const age = received ? days(received) : cases.map(historyAge).reduce<number | null>((a, b) => (b == null ? a : a == null ? b : Math.min(a, b)), null);
  return { ordered, received, age };
}

/** The client's records release: signed and less than a year old. */
export function releaseStatus(m: ExpMatter): { ok: boolean; expired: boolean; signedAt?: string; expiresOn?: string } {
  if (!m.release) return { ok: false, expired: false };
  const d = new Date(m.release.signedAt.length <= 10 ? `${m.release.signedAt}T12:00:00` : m.release.signedAt);
  d.setFullYear(d.getFullYear() + 1);
  const expiresOn = d.toISOString().slice(0, 10);
  const expired = d.getTime() < Date.now();
  return { ok: !expired, expired, signedAt: m.release.signedAt.slice(0, 10), expiresOn };
}

/** Charges still missing what the minutes should tell us. */
export function caseGaps(c: ExpCase): string[] {
  const out: string[] = [];
  const all = c.dockets.flatMap((d) => d.charges).filter((ch) => !isHold(ch.description));
  const unknown = all.filter((ch) => ch.disposition === "Unknown").length;
  if (unknown) out.push(`${c.number}: ${unknown} charge${unknown > 1 ? "s" : ""} with disposition Unknown`);
  const needClass = all.filter((ch) => ["Convicted", "Set aside", "Deferred adjudication"].includes(ch.disposition) && !/^(misdemeanor|felony)$/i.test(ch.classification ?? "")).length;
  if (needClass) out.push(`${c.number}: set misdemeanor / felony on ${needClass} charge${needClass > 1 ? "s" : ""}`);
  if (all.some((ch) => ch.disposition === "Convicted") && !c.completedOn) out.push(`${c.number}: enter the date the sentence was completed`);
  return out;
}

export function matterSteps(m: ExpMatter, all: ExpCase[], jur: (id: string) => Jurisdiction | undefined): Step[] {
  const cases = all.filter((c) => !c.draft);
  const rtr = rightToReview(m, cases);
  const left: Record<Step["key"], string[]> = { intake: [], order: [], enter: [], request: [], update: [], review: [], prefile: [], file: [] };
  let stop: string | undefined;

  // 1. Intake
  if (m.intake.status === "inquiry") left.intake.push("Send the intake to the client");
  else if (m.intake.status === "sent" || m.intake.status === "in_progress") left.intake.push("Client to finish the intake");
  else if (m.intake.status === "submitted") left.intake.push("Review the intake (Mark intake reviewed)");
  if (m.intake.idDoc !== "received") left.intake.push("Photo ID not received");
  if (!m.engagement) left.intake.push("Engagement letter not accepted");
  const rel = releaseStatus(m);
  if (!rel.ok) left.intake.push(rel.expired ? `Records release expired (signed ${rel.signedAt}) — get a new one signed` : "Records release not signed — send it from the client's Signatures tab, or record a paper copy");
  if (m.intake.additional.pendingCharges === "yes") stop = "The client says a charge is pending. Louisiana won't expunge while anything is open — confirm before going further.";
  // Cases already entered by staff mean intake was handled outside the portal.
  const intakeDone = (m.intake.status === "reviewed" || cases.length > 0) && rel.ok && left.intake.every((x) => !x.startsWith("Client") && !x.startsWith("Send") && !x.startsWith("Review"));

  // 2. Order the Right to Review
  if (!rtr.ordered && !rtr.received) left.order.push("Order the Right to Review from LSP BCII, then click Mark ordered");

  // 3. Enter cases
  if (!rtr.received) left.enter.push(rtr.ordered ? `Waiting for the Right to Review (ordered ${days(rtr.ordered)} day${days(rtr.ordered) === 1 ? "" : "s"} ago) — click Mark received when it arrives` : "Waiting for the Right to Review");
  if (!cases.length) left.enter.push("Add one case per arrest from the report");

  // 4. Requests
  const offices = new Set<string>();
  for (const c of cases.filter((x) => !closed(x))) {
    const j = jur(c.jurisdictionId);
    const need = neededRecords(c, j);
    need.filter((n) => !n.optional && !isDa(n) && !hasRecord(c, n.docType)).forEach((n) => offices.add(n.custodian?.name ?? ""));
    const skip = new Set(notNeeded(c, need).map((r) => r.id));
    for (const r of c.records.filter((r) => r.required && OPEN(r) && !isDa(r) && r.kind !== "criminal_history" && !skip.has(r.id))) offices.add(r.custodianName || officeFor(c, j, r.docType)?.name || "");
  }
  const unattached = rtr.received ? cases.filter((c) => !closed(c) && c.records.some((r) => r.kind === "criminal_history" && (r.status === "not_requested" || r.status === "requested"))).map((c) => c.number) : [];
  if (unattached.length) left.request.push(`Attach the Right to Review to ${unattached.join(", ")} (it's already on file)`);
  if (offices.size && !rel.ok) left.request.push("Get the client's signed records release before sending requests");
  if (offices.size) {
    const named = [...offices].filter(Boolean);
    left.request.push(`${offices.size} request${offices.size > 1 ? "s" : ""} to send${named.length ? `: ${named.join(" · ")}` : ""}${offices.has("") ? `${named.length ? " · " : ": "}one office to pick` : ""} — click Request by office`);
  }
  // 5. Records in, cases updated
  const waiting = cases.flatMap((c) => c.records.filter((r) => r.required && !isDa(r) && r.kind !== "criminal_history" && r.status === "requested")).length;
  const toVerify = cases.flatMap((c) => c.records.filter((r) => r.required && !isDa(r) && (r.status === "received" || r.status === "incomplete"))).length;
  if (waiting) left.update.push(`Waiting on ${waiting} requested record${waiting > 1 ? "s" : ""}`);
  if (toVerify) left.update.push(`${toVerify} record${toVerify > 1 ? "s" : ""} received — verify ${toVerify > 1 ? "them" : "it"}`);
  for (const c of cases.filter((x) => !closed(x))) left.update.push(...caseGaps(c));

  // 6. Review and plan
  const unreviewed = cases.filter((c) => !closed(c) && !c.screening.reviews.length).map((c) => c.number);
  if (unreviewed.length) left.review.push(`Record the screening review on ${unreviewed.join(", ")}`);

  // 7. Before filing
  for (const c of cases.filter((x) => !closed(x) && !x.filing.filedAt)) {
    const da = neededRecords(c, jur(c.jurisdictionId)).find(isDa);
    if (!da || da.optional) continue;
    const r = c.records.find(isDa);
    if (!r) left.prefile.push(`${c.number}: add the DA certification to the checklist`);
    else if (r.status === "not_requested") left.prefile.push(`${c.number}: request the DA certification`);
    else if (r.status !== "verified") left.prefile.push(`${c.number}: DA certification ${r.status === "requested" ? "requested — waiting" : "received — verify it"}`);
  }
  if (rtr.age != null && rtr.age > 60 && cases.some((c) => !closed(c) && !c.filing.filedAt)) left.prefile.push(`The Right to Review is ${rtr.age} days old — order a fresh one before filing`);

  // 8. File and wait
  const open = cases.filter((c) => !closed(c));
  const unfiled = open.filter((c) => !c.filing.filedAt).map((c) => c.number);
  const filed = open.filter((c) => c.filing.filedAt).map((c) => c.number);
  if (unfiled.length) left.file.push(`Not filed yet: ${unfiled.join(", ")}`);
  if (filed.length) left.file.push(`Filed, waiting on the court: ${filed.join(", ")}`);
  if (!cases.length) left.file.push("No cases yet");

  const done: Record<Step["key"], boolean> = {
    intake: intakeDone,
    order: !left.order.length,
    enter: !left.enter.length,
    request: cases.length > 0 && !left.request.length,
    update: cases.length > 0 && !left.update.length && !left.request.length,
    review: cases.length > 0 && !left.review.length,
    prefile: cases.length > 0 && !left.prefile.length,
    file: cases.length > 0 && !left.file.length,
  };
  const current = STEP_DEFS.find((d) => !done[d.key])?.key;
  const at = STEP_DEFS.findIndex((d) => d.key === current);
  // Steps after the current one are still to do, even if nothing is missing on them yet.
  return STEP_DEFS.map((d, i) => ({ ...d, left: done[d.key] ? [] : left[d.key], stop: d.key === "intake" ? stop : undefined, state: at === -1 || i < at ? "done" : i === at ? "current" : "todo" }));
}
