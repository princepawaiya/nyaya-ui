import {invitationIsolatedDb,institutionalWriteOrigin} from "./invitation-isolation";
export const communicationEnabled=()=>invitationIsolatedDb()&&process.env.SAMANJASYA_INVITATIONS_ENABLED==="true"&&process.env.SAMANJASYA_COMMUNICATIONS_ENABLED==="true";
export const communicationOrigin=(origin:string|null)=>communicationEnabled()&&institutionalWriteOrigin(origin);
export const communicationSender="contact@samanjasya.com";
export const syntheticRecipient=(v:unknown):v is string=>typeof v==="string"&&v.length<=254&&/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z0-9-]+\.)+invalid$/i.test(v);
