/**
 * Which records a case needs, worked out from what's on the case: each charge's disposition, whether it went
 * to court, probation, and detainer-only arrests. Each item says why it's needed and who usually holds it
 * (matched against the jurisdiction's records custodians). A planning aid for staff, not legal advice: the
 * jurisdiction's verified rules and the clerk's instructions decide what a filing actually needs.
 */
import type { Charge, Custodian, ExpCase, Jurisdiction } from "./config";

export type Needed = { docType: string; reason: string; custodian?: { id: string; name: string }; optional?: boolean };

export const DOC = {
  history: "Criminal history report",
  arrest: "Arrest report",
  minutes: "Court minutes",
  refusal: "Refusal / no-process documentation (certified)",
  dismissal: "Dismissal or acquittal documentation",
  setAside: "Set-aside documentation",
  diversion: "Diversion completion documentation",
  supervision: "Probation or parole completion documentation",
  da: "District Attorney certification",
} as const;

/** Documents the court minutes normally cover, so they aren't separate requests unless the clerk says so. */
export const COVERED_BY_MINUTES = ["Final disposition", "Judgment of conviction", "Sentence information"];

const isHold = (ch: Charge) => /\b(detainer|hold)\b/i.test(ch.description);
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const norm = (s: string) => s.trim().toLowerCase();

/** The offices that usually hold each kind of record for this case (from the jurisdiction's custodians). */
function offices(c: ExpCase, j?: Jurisdiction) {
  const cus = (j?.custodians ?? []).filter((x) => !x.locality || norm(x.locality) === norm(c.locality));
  const pick = (x?: Custodian) => (x ? { id: x.id, name: x.name } : undefined);
  const ag = norm(c.arrestingAgency).replace(/\b(records|department|dept\.?)\b/g, "").replace(/\bpd\b/, "police").trim();
  return {
    state: pick(cus.find((x) => x.type === "State repository")),
    clerk: pick(cus.find((x) => x.type === "Clerk of court")),
    agency: ag ? pick(cus.find((x) => x.type === "Law enforcement" && (norm(x.name).includes(norm(c.arrestingAgency)) || norm(x.name).includes(ag)))) : undefined,
    pnp: pick(cus.find((x) => /probation|parole/i.test(x.name))),
    da: pick(cus.find((x) => /district attorney/i.test(x.name))),
  };
}

/** Who usually holds a record of this type for this case (for records entered without an office). */
export function officeFor(c: ExpCase, j: Jurisdiction | undefined, docType: string) {
  const o = offices(c, j);
  const d = docType.toLowerCase();
  if (/district attorney/.test(d)) return o.da;
  if (/criminal history|right to review/.test(d)) return o.state;
  if (/probation|parole/.test(d)) return o.pnp ?? o.clerk;
  if (/arrest/.test(d)) return o.agency;
  if (/minutes|disposition|judgment|sentence|dismissal|acquittal|refusal|no-process|set-aside|diversion/.test(d)) return o.clerk;
  return undefined;
}

export function neededRecords(c: ExpCase, j?: Jurisdiction): Needed[] {
  const { state, clerk, agency, pnp, da } = offices(c, j);

  // Every charge, labelled "Charge 2" (or "Docket 9468-13, charge 2" when there's more than one docket).
  const charges = c.dockets.flatMap((d, di) => d.charges.map((ch, ci) => ({ ch, label: c.dockets.length > 1 ? `docket ${d.docketNumber || di + 1}, charge ${ci + 1}` : `charge ${ci + 1}` })));
  const by = (test: (ch: Charge) => boolean) => charges.filter((x) => test(x.ch)).map((x) => x.label);
  const court = charges.filter((x) => !isHold(x.ch));
  const out: Needed[] = [];

  out.push({ docType: DOC.history, reason: "Needed for every case: the state record of the arrests and charges.", custodian: state });
  out.push({ docType: DOC.arrest, reason: `Shows the arrest and the charges booked${c.arrestingAgency ? ` by ${c.arrestingAgency}` : ""}.`, custodian: agency });
  if (court.length) out.push({ docType: DOC.minutes, reason: "Shows how each charge ended (and any plea, sentence, probation or set-aside). Ask for certified copies.", custodian: clerk });

  const refused = by((ch) => ch.disposition === "Refused / not prosecuted");
  if (refused.length) out.push({ docType: DOC.refusal, reason: `${cap(list(refused))} ${refused.length > 1 ? "were" : "was"} not prosecuted (NPO / refused). Ask the clerk for certified proof.`, custodian: clerk });
  const dismissed = by((ch) => ch.disposition === "Dismissed" || ch.disposition === "Acquitted / not guilty");
  if (dismissed.length) out.push({ docType: DOC.dismissal, reason: `${cap(list(dismissed))}: dismissed or acquitted.`, custodian: clerk });
  const setAside = by((ch) => ch.disposition === "Set aside" || ch.disposition === "Deferred adjudication");
  if (setAside.length) out.push({ docType: DOC.setAside, reason: `${cap(list(setAside))}: deferred or set aside. Get a certified copy of the order of dismissal / set-aside (in Louisiana, under Art. 893), if one was entered.`, custodian: clerk });
  const diverted = by((ch) => ch.disposition === "Diverted / pretrial intervention");
  if (diverted.length) out.push({ docType: DOC.diversion, reason: `${cap(list(diverted))}: diversion. Proof it was completed.` });
  const supervised = !!c.supervision?.trim() || charges.some((x) => /probation|parole/i.test(x.ch.sentence ?? ""));
  if (supervised) out.push({ docType: DOC.supervision, reason: "This case had probation or parole. Court minutes often don't show it was completed.", custodian: pnp });
  // The DA certification comes last: only once every charge's outcome is known from the records.
  const unresolved = charges.some((x) => !isHold(x.ch) && (x.ch.disposition === "Unknown" || x.ch.disposition === "Pending"));
  if (c.state === "LA" && !unresolved) {
    const convicted = by((ch) => ch.disposition === "Convicted");
    const cleared = by((ch) => ["Refused / not prosecuted", "Dismissed", "Acquitted / not guilty", "Diverted / pretrial intervention"].includes(ch.disposition));
    if (convicted.length) out.push({ docType: DOC.da, reason: `${cap(list(convicted))}: a conviction. The DA certifies the clean waiting period (5 years for a misdemeanor, 10 for a felony) with no new convictions or pending charges.`, custodian: da });
    else if (cleared.length) out.push({ docType: DOC.da, reason: "Optional: for the fee waiver. The DA certifies no felony convictions and no pending felony charges, so the expungement fees are waived.", custodian: da, optional: true });
  }
  return out;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Checklist entries this case doesn't need (only ones not yet requested, so nothing in progress is flagged). */
export function notNeeded(c: ExpCase, needed: Needed[]) {
  const want = new Set(needed.map((n) => norm(n.docType)));
  const court = c.dockets.some((d) => d.charges.some((ch) => !isHold(ch)));
  const standard = new Set(Object.values(DOC).map(norm));
  const covered = new Set(COVERED_BY_MINUTES.map(norm));
  // Only the standard documents are ever flagged — anything staff added by hand is left alone.
  return c.records.filter((r) => r.status === "not_requested" && !want.has(norm(r.docType)) && (standard.has(norm(r.docType)) || (court && covered.has(norm(r.docType)))));
}

export const hasRecord = (c: ExpCase, docType: string) => c.records.some((r) => norm(r.docType) === norm(docType));
