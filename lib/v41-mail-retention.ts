import type {PoolConnection,RowDataPacket} from "mysql2/promise";
// Called only inside the existing authorized permanent deletion transaction.
// Cancel multi-recipient drafts rather than retaining deleted personal data.
// Never remove unrelated recipients' completed history.
export async function purgeV41Mail(c:PoolConnection,id:string){
 const names=["v41_mail_senders","v41_mail_settings","v41_mail_user_grants","v41_mail_role_grants","v41_mail_operations","v41_mail_outbox","v41_mail_events","v41_applicant_email_index","v41_applicant_recovery_requests","v41_applicant_access_consents","v41_mail_operation_applications"];
 const [r]=await c.execute<RowDataPacket[]>("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ("+names.map(()=>"?").join(",")+")",names);
 const n=Number(r[0].n);if(n===0)return;if(n!==names.length)throw Error("Incomplete communication schema");
 await c.execute("UPDATE v41_mail_operations o JOIN v41_mail_operation_applications a ON a.operation_id=o.id SET o.encrypted_draft=X'',o.otp_digest=NULL,o.state=IF(o.state='awaiting_otp','cancelled',o.state) WHERE a.application_id=?",[id]);
 await c.execute("UPDATE v41_mail_outbox m JOIN v41_mail_operation_applications a ON a.operation_id=m.operation_id SET m.encrypted_payload=NULL,m.state=IF(m.state='queued','suppressed',m.state) WHERE a.application_id=? AND m.reason='dispatch_otp'",[id]);
 await c.execute("DELETE e FROM v41_mail_events e JOIN v41_mail_outbox m ON m.id=e.message_id WHERE m.application_id=?",[id]);
 await c.execute("DELETE FROM v41_mail_outbox WHERE application_id=?",[id]);
 await c.execute("DELETE FROM v41_mail_operation_applications WHERE application_id=?",[id]);
 for(const t of ["v41_applicant_email_index","v41_applicant_recovery_requests","v41_applicant_access_consents"])await c.execute("DELETE FROM "+t+" WHERE application_id=?",[id]);
}
