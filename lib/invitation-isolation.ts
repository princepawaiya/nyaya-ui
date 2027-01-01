// The synthetic database identity is never broadened to production.
export const invitationIsolatedDb=()=>process.env.DB_HOST==="127.0.0.1"&&process.env.DB_NAME==="sam_ci_invitation"&&process.env.DB_PORT==="33078";
const live="https://samanjasya-odr-empanelment.samanjasya.com";
// Production opt-in is separate from the synthetic environment and from permanent guards.
export function invitationProductionReady(){
 const e=process.env;
 const keys=["SAMANJASYA_INVITATION_KEY","SAMANJASYA_REFERENCE_SEQUENCE_KEY","SAMANJASYA_STORAGE_KEY","SAMANJASYA_ADMIN_MFA_KEY"] as const;
 const values=keys.map(k=>e[k]??"");
 return !invitationIsolatedDb()&&e.NODE_ENV==="production"&&
 e.SAMANJASYA_V4_PRODUCTION_MODE==="true"&&e.SAMANJASYA_INVITATION_ORIGIN===live&&
 !!e.DB_HOST&&!!e.DB_USER&&!!e.DB_PASSWORD&&!!e.DB_NAME&&
 e.DB_NAME===e.SAMANJASYA_V4_PRODUCTION_DB_NAME&&!/^sam_ci(?:_|$)/i.test(e.DB_NAME)&&
 e.SAMANJASYA_ADMIN_LOGIN_ENABLED==="true"&&e.SAMANJASYA_CLAMAV_ENABLED==="true"&&
 !!e.SAMANJASYA_PRIVATE_STORAGE?.startsWith("/")&&
 e.SAMANJASYA_PROTECTED_FIXTURE!=="true"&&e.SAMANJASYA_SYNTHETIC_SMTP_ENABLED!=="true"&&
 e.SAMANJASYA_COMMUNICATIONS_ENABLED!=="true"&&
 values.every(v=>/^[a-f0-9]{64}$/i.test(v)&&!/^([a-f0-9]{2})\1{31}$/i.test(v))&&
 new Set(values.map(v=>v.toLowerCase())).size===values.length;
}
export const invitationWorkflowEnvironment=()=>invitationIsolatedDb()||invitationProductionReady();
// Never allow disabling the feature flag to bypass evidence, correction or retention guards.
export const v4ProductionProtectionRequired=()=>!invitationIsolatedDb()&&(process.env.NODE_ENV==="production"||process.env.SAMANJASYA_V4_PRODUCTION_MODE==="true");
export const v4InstitutionalGuardsRequired=()=>invitationIsolatedDb()||v4ProductionProtectionRequired();
export function institutionalWriteOrigin(origin:string|null){
 if(!invitationIsolatedDb())return origin===live;
 const expected=process.env.SAMANJASYA_INVITATION_ORIGIN;
 return process.env.SAMANJASYA_INVITATIONS_ENABLED==="true"&&!!expected&&/^https:\/\/[^/]+$/.test(expected)&&expected!==live&&origin===expected;
}
