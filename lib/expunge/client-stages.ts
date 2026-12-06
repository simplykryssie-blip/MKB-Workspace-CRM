/** Client-facing expungement progress for the portal: the matter's stage in plain language. No case details. */
export const CLIENT_STAGES: { stage: string; title: string; text: string }[] = [
  { stage: "Intake", title: "Getting started", text: "Finish your intake and send a photo ID. Have ready every name you've used and any arrests you remember." },
  { stage: "Records collection", title: "Gathering your records", text: "We order your criminal history from State Police, then the court and arrest records for each case. Offices usually take a few weeks." },
  { stage: "Screening", title: "Reviewing your records", text: "We match each record to your cases and work out what can be filed now and what has a waiting period. We'll go over the plan with you." },
  { stage: "Document preparation", title: "Preparing your paperwork", text: "We prepare your motion and get the District Attorney's certification where it's needed. You'll review and approve before anything is filed." },
  { stage: "Filing", title: "Filing with the court", text: "We file with the Clerk of Court and send copies to the agencies." },
  { stage: "Court action", title: "Waiting on the court", text: "The agencies have about 60 days to respond, then the judge signs the order." },
  { stage: "Completed", title: "Complete", text: "Your order is signed and the agencies have been notified." },
];
