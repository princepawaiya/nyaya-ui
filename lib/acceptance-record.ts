import { createHash, randomUUID } from "node:crypto";
import { declarations, validateApplication } from "./application-validation";

type ValidApplication = Extract<ReturnType<typeof validateApplication>, {ok:true}>;
type Policy = {version:string; bytes:Buffer};
const hash = (bytes:Buffer) => createHash("sha256").update(bytes).digest("hex");

// The caller must load institution-approved, immutable policy snapshots from trusted server storage.
// Never accept policy versions, timestamps or hashes supplied by the applicant as authoritative.
export function buildAcceptanceRecord(application:ValidApplication, rules:Policy, privacy:Policy, presented:{rulesSha256:string;privacySha256:string}) {
  if (!application.ok) throw new Error("Application validation required");
  if (!rules.version.trim() || !privacy.version.trim() || !rules.bytes.length || !privacy.bytes.length) throw new Error("Approved policy snapshots required");
  const rulesSha256 = hash(rules.bytes);
  const privacySha256 = hash(privacy.bytes);
  if (presented.rulesSha256 !== rulesSha256 || presented.privacySha256 !== privacySha256) throw new Error("Policy changed; applicant must review and accept again");
  const applicantName = application.data.declarationName;
  const declarationDate = application.data.declarationDate;
  if (typeof applicantName !== "string" || !applicantName.trim() || typeof declarationDate !== "string" || !declarationDate) throw new Error("Declaration identity required");
  const applicationId = randomUUID();
  const acceptedAt = new Date().toISOString();
  const reference = "SAM-" + acceptedAt.slice(0,4) + "-" + applicationId.toUpperCase();
  return {
    applicationId, reference, acceptedAt, applicantName, declarationDate,
    rulesVersion:rules.version, rulesSha256,
    privacyVersion:privacy.version, privacySha256,
    acceptanceText:{...declarations},
    truthAccepted:true, discretionAccepted:true, rulesAccepted:true, privacyAccepted:true
  };
}
