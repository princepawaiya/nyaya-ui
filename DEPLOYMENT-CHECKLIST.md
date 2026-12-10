# Samanjasya ODR release checklist

Keep the existing application fields and assessment workflow. Do not publish standalone Mediation Rules. Do not activate Singapore storage.

## Required before accepting applications
- [ ] Confirm Indian hosting and private filesystem outside webroot.
- [ ] Install PostgreSQL driver, configure connection pool and execute migrations 001 and 002 with least-privilege database roles.
- [ ] Approve and archive immutable Empanelment Rules and Privacy Notice snapshots; bind displayed hashes to submission.
- [ ] Connect submission-service to the existing form and endpoint; enforce request size limits before multipart parsing.
- [ ] Configure local malware scanner, durable request reservations and orphan-file reconciliation.
- [ ] Implement administrator authentication, MFA and database-backed sessions; connect authorised application register and document access.
- [ ] Restore existing assessment and acknowledgement workflow; verify fee and eligibility against approved rules.
- [ ] Test valid and invalid applications, missing consent, changed policy, duplicate requests, failed uploads, rollback, unauthorised access and backup restoration with synthetic data only.
- [ ] Configure HTTPS and custom domain samanjasya-odr-empanelment.samanjasya.com.
- [ ] Enable submissions only after all required checks pass.

## Configuration
Keep secrets outside GitHub. SAMANJASYA_SUBMISSIONS_ENABLED=false until release. Configure SAMANJASYA_PRIVATE_STORAGE and SAMANJASYA_STORAGE_KEY on the private server. Never put applicant data in GitHub or Vercel preview storage.
