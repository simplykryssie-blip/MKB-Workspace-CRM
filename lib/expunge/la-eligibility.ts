/**
 * Louisiana: a suggested article and waiting period for each charge on a case, from La. C.Cr.P. Arts. 976–978
 * as entered by MKB. A starting point for staff review only — it never labels anything eligible or ineligible,
 * and the jurisdiction's verified rules, the DA's certification and the court decide.
 */
import type { Charge, ExpCase } from "./config";

export type Tone = "success" | "info" | "warning" | "danger" | "neutral";
export type Suggestion = { label: string; article: string; route: string; status: string; tone: Tone; notes: string[] };

const fmt = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const addYears = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setFullYear(d.getFullYear() + n); return d.toISOString().slice(0, 10); };
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const today = () => new Date().toISOString().slice(0, 10);

const st = (ch: Charge) => (ch.statute ?? "").replace(/\s+/g, "").toLowerCase();
const text = (ch: Charge) => `${ch.description} ${ch.statute ?? ""}`.toLowerCase();
const isHold = (ch: Charge) => /\b(detainer|hold)\b/i.test(ch.description);
const isDwi = (ch: Charge) => /14:98\b/.test(st(ch)) || /\b(dwi|operating (a )?vehicle while intoxicated)\b/i.test(ch.description);
const isFelony = (ch: Charge) => /felony/i.test(ch.classification ?? "");
const isMisd = (ch: Charge) => /misdemeanor/i.test(ch.classification ?? "");

/** Never eligible for a misdemeanor expungement (Art. 977): sex offenses, domestic abuse battery, stalking. */
const misdExcluded = (ch: Charge) =>
  /14:35\.3\b/.test(st(ch)) || /14:40\.2\b/.test(st(ch)) || /\b(domestic abuse battery|stalking|sex offen[cs]e|indecent|obscenity)\b/.test(text(ch));
/**
 * Felony exclusions (Art. 978): crimes of violence (R.S. 14:2(B)), sex offenses / offenses against a minor,
 * domestic abuse battery, most drug distribution/manufacturing. Only common statutes are recognised here —
 * every felony still needs checking against R.S. 14:2(B).
 */
const VIOLENT = ["14:28.1", "14:29", "14:30", "14:30.1", "14:31", "14:32.6", "14:32.7", "14:32.8", "14:34", "14:34.1", "14:34.6", "14:34.7", "14:35.3", "14:37", "14:37.4", "14:37.7", "14:40.2", "14:42", "14:42.1", "14:43", "14:43.5", "14:44", "14:44.1", "14:44.2", "14:45", "14:46.2", "14:51", "14:55", "14:60", "14:62.2", "14:62.8", "14:64", "14:64.1", "14:64.2", "14:64.3", "14:64.4", "14:65", "14:65.1", "14:94"];
/** Since Aug. 1, 2024, six violent felonies have a special 10-year route (verify before relying on it). */
const SPECIAL_2024 = ["14:34", "14:34.1", "14:55", "14:65", "14:65.1", "14:94"];
const has = (list: string[], ch: Charge) => { const x = st(ch).replace(/^r\.?s\.?/, ""); return list.some((s) => x === s || (x.startsWith(s) && !/[.\d]/.test(x.charAt(s.length)))); };
const felonyExcluded = (ch: Charge): string | null => {
  if (has(SPECIAL_2024, ch)) return "special-2024";
  if (has(VIOLENT, ch) || /\b(crime of violence|armed robbery|carjacking|kidnapping|murder|manslaughter|rape)\b/.test(text(ch))) return "violent";
  if (/\b(sex offen[cs]e|indecent behavior|juvenile|minor|pornography)\b/.test(text(ch))) return "sex";
  if (/\b(distribut|manufactur|intent to distribute|pwitd)\b/.test(text(ch)) || /40:96[6-9]\(a\)|40:970\(a\)/.test(st(ch))) return "drugs";
  return null;
};

export function laSuggestions(c: ExpCase): Suggestion[] {
  const charges = c.dockets.flatMap((d, di) => d.charges.map((ch, ci) => ({ ch, label: `${c.dockets.length > 1 ? `Docket ${d.docketNumber || di + 1}, c` : "C"}harge ${ci + 1}: ${ch.description || "(no description)"}` })));
  const done = c.completedOn;
  const now = today();
  return charges.map(({ ch, label }): Suggestion => {
    const s = (article: string, route: string, status: string, tone: Tone, notes: string[] = []) => ({ label, article, route, status, tone, notes });
    if (isHold(ch)) return s("—", "A hold / detainer, not a charge", "Ask the clerk whether this arrest needs its own motion", "neutral");
    switch (ch.disposition) {
      case "Pending":
        return s("—", "Charge still pending", "Can't be expunged while pending", "danger");
      case "Unknown":
        return s("—", "Disposition unknown", "Needs the court minutes", "warning", ["Once the outcome is entered, a route is suggested here."]);
      case "Refused / not prosecuted":
      case "Dismissed":
      case "Acquitted / not guilty":
        return s("Art. 976", "Arrest that didn't end in a conviction", "No waiting period", "success", ["Fees may be waived if the DA certifies no felony convictions and no pending felony charges."]);
      case "Diverted / pretrial intervention":
        if (isDwi(ch)) {
          if (!c.arrestDate) return s("Art. 976", "DWI pretrial diversion", "Waits 5 years from the arrest date — enter the arrest date", "warning");
          const from = addYears(c.arrestDate, 5);
          return s("Art. 976", "DWI pretrial diversion", from <= now ? `5-year wait ended ${fmt(from)}` : `Waits until ${fmt(from)} (5 years from arrest)`, from <= now ? "success" : "info");
        }
        return s("Art. 976", "Diversion completed (no conviction)", "No waiting period once diversion is complete", "success");
      case "Set aside":
        if (isFelony(ch)) return s("Art. 978", "Felony set aside and dismissed under Art. 893(E)", "No waiting period", "success", ["Attach the certified set-aside order."]);
        if (isMisd(ch)) return s("Art. 977", "Misdemeanor set aside and dismissed under Art. 894(B)", "No waiting period", "success", ["Attach the certified set-aside order."]);
        return s("Art. 977 / 978", "Set aside and dismissed", "No waiting period once classified", "warning", ["Set the classification (misdemeanor or felony) to confirm the article."]);
      case "Deferred adjudication":
        return s(isFelony(ch) ? "Art. 978" : isMisd(ch) ? "Art. 977" : "Art. 977 / 978", `Deferred — ${isFelony(ch) ? "Art. 893" : "Art. 894"}`, "No waiting period once the court sets it aside and dismisses it", "info", ["Confirm with the clerk whether the set-aside / dismissal was granted, and get the certified order. If not, the conviction route and its waiting period apply."]);
      case "Convicted": {
        if (!isFelony(ch) && !isMisd(ch)) return s("Art. 977 / 978", "Conviction", "Set the classification to see the waiting period", "warning");
        const felony = isFelony(ch);
        const years = felony ? 10 : 5;
        const notes: string[] = [`Needs a DA certification of the clean ${years}-year period.`];
        if (felony) {
          const ex = felonyExcluded(ch);
          if (ex === "special-2024") notes.unshift("One of the six violent felonies with a special 10-year route since Aug. 1, 2024 (verify before relying on it). Needs a contradictory hearing.");
          else if (ex) return s("Art. 978", "Felony conviction", ex === "violent" ? "Crime of violence — generally not expungeable" : ex === "sex" ? "Sex offense / offense against a minor — not expungeable" : "Drug distribution / manufacturing — generally not expungeable", "danger", ["Check against R.S. 14:2(B) and the Art. 978 exceptions — legal review needed."]);
          notes.push("A first-offender pardon may also qualify (not for crimes of violence or sex offenses).", "Frequency limit: one felony expungement per 15 years.");
        } else {
          if (misdExcluded(ch)) return s("Art. 977", "Misdemeanor conviction", "Sex offense, domestic abuse battery or stalking — not expungeable", "danger");
          if (/40:966/.test(st(ch)) && /marijuana|cannabis/i.test(text(ch))) notes.unshift("First-offense simple possession of marijuana: 90 days from conviction instead.");
          notes.push("Frequency limit: one misdemeanor expungement per 5 years.");
          if (isDwi(ch)) notes.push("DWI: one expungement per 10 years.");
        }
        notes.push(felony ? "No other criminal convictions and no pending charges during the 10 years." : "No felony conviction and no pending felony charge during the 5 years.");
        if (!done) return s(felony ? "Art. 978" : "Art. 977", `${felony ? "Felony" : "Misdemeanor"} conviction — ${years} years after the sentence is complete`, "Enter the date the sentence / probation was completed", "warning", notes);
        const from = addYears(done, years);
        const marijuana = /40:966/.test(st(ch)) && /marijuana|cannabis/i.test(text(ch)) && ch.convictionDate ? addDays(ch.convictionDate, 90) : null;
        if (marijuana && marijuana <= now) return s("Art. 977", "First-offense marijuana possession", `90 days passed ${fmt(marijuana)}`, "success", notes);
        return s(felony ? "Art. 978" : "Art. 977", `${felony ? "Felony" : "Misdemeanor"} conviction — ${years} years after completion (${fmt(done)})`, from <= now ? `${years}-year wait ended ${fmt(from)}` : `Waits until ${fmt(from)}`, from <= now ? "success" : "info", notes);
      }
      default:
        return s("—", "Disposition not recognised", "Review", "warning");
    }
  });
}

/** Days since the Right to Review / criminal history report on the case was received (null if none received). */
export function historyAge(c: ExpCase): number | null {
  const got = c.records.filter((r) => r.kind === "criminal_history" && r.receivedAt).map((r) => r.receivedAt!).sort().pop();
  return got ? Math.floor((Date.now() - new Date(`${got}T12:00:00`).getTime()) / 864e5) : null;
}
