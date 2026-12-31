// Preserve all existing origin behavior outside the explicitly isolated V4 CI database.
export const invitationIsolatedDb=()=>process.env.DB_HOST==="127.0.0.1"&&process.env.DB_NAME==="sam_ci_invitation"&&process.env.DB_PORT==="33078";
const live="https://samanjasya-odr-empanelment.samanjasya.com";
export function institutionalWriteOrigin(origin:string|null){
 if(!invitationIsolatedDb())return origin===live;
 const expected=process.env.SAMANJASYA_INVITATION_ORIGIN;
 return process.env.SAMANJASYA_INVITATIONS_ENABLED==="true"&&!!expected&&/^https:\/\/[^/]+$/.test(expected)&&expected!==live&&origin===expected;
}
