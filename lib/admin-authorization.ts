import "server-only";

export const permissions = [
 "users.manage","system.configure","applications.read","documents.read",
 "scrutiny.record","assessment.record","training.record","decisions.record",
 "certificates.issue","audit.read"
] as const;
export type Permission = typeof permissions[number];
export type Role = "super_admin"|"registrar"|"scrutiny_officer"|"assessment_officer"|"committee_member"|"audit_officer";
const grants:Record<Role,readonly Permission[]> = {
 super_admin:["users.manage","system.configure","decisions.record","certificates.issue"],
 registrar:["applications.read","documents.read","decisions.record","certificates.issue"],
 scrutiny_officer:["applications.read","documents.read","scrutiny.record"],
 assessment_officer:["applications.read","assessment.record","training.record"],
 committee_member:["applications.read","documents.read"],
 audit_officer:["audit.read"]
};
export interface VerifiedSession {
 userId:string;
 roles:Role[];
 active:boolean;
 expiresAt:number;
 mfaVerified:boolean;
}
// Only a trusted server-side session verifier may construct this object.
// Never use roles, identity or MFA flags from request bodies or headers.
export function requirePermission(session:VerifiedSession|null, permission:Permission) {
 if(!session || !session.active || !session.userId || !session.mfaVerified || !Number.isFinite(session.expiresAt) || session.expiresAt<=Date.now()) throw new Error("Access denied");
 if(!permissions.includes(permission) || !session.roles.some(role=>Object.prototype.hasOwnProperty.call(grants,role)&&grants[role].includes(permission))) throw new Error("Access denied");
 return session.userId;
}
// Role permission alone does not authorize a particular applicant record.
// Callers must additionally enforce assignment scope, conflicts, committee quorum,
// delegated authority and audited access before any production action.
