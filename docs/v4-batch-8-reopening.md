# V4.0 Batch 8 — controlled reopening and renewed institutional attestation

Staging only. The synthetic database and feature flag SAMANJASYA_INVITATION_REOPEN_ENABLED are required, in addition to the existing invitation and targeted correction flags. Do not apply migration 029 on production.

A current independent Registrar can open a linked applicant record before any eligibility, assessment, training, official assessment attempt, decision or certificate exists. The original handover is immutable; the new ledger records the Registrar, timestamp, encrypted reason, prior application snapshot and correction event anchor. No record or document is deleted.

Open a targeted applicant correction via the existing correction workspace. The applicant authenticates and makes only authorized corrections; the existing scrutiny process accepts the correction. Fresh scrutiny, recommendation and Registrar approval events are required, then a Registrar confirms the applicant's accepted Rules version, identity and fresh consent reference. Re-attestation is append-only and future progression resolves the latest valid attestation. Prior formal exemption is not inherited; independently renewed exemption evidence is needed or the normal assessment process applies. Mandatory training remains unchanged.

While a reopening is pending, review/decision/certificate progression remains blocked even with the flag disabled. Existing progressed records and certificates cannot be reopened by this workflow. No cancellation shortcut or retrospective rewriting is provided. Existing production behavior is unchanged; all testing uses synthetic data. Batch 9 remains communications transport isolation and Batch 10 final acceptance.
