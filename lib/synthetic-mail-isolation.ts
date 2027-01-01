import {communicationEnabled} from "./communication-isolation";
// Deliberately no configurable remote host, credentials, port, or live origin.
export const syntheticSmtpHost="127.0.0.1";
export const syntheticSmtpPort=33259;
export const syntheticSmtpEnabled=()=>communicationEnabled()&&process.env.SAMANJASYA_SYNTHETIC_SMTP_ENABLED==="true"&&process.env.SAMANJASYA_INVITATION_ORIGIN==="https://synthetic.example.invalid";
