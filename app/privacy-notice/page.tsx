import Navbar from "@/components/Navbar";

export default function PrivacyNotice() {
  return <><Navbar /><main className="max-w-3xl mx-auto px-6 py-12 text-[#102b40] space-y-5">
    <h1 className="text-3xl font-bold">Applicant Privacy Notice</h1>
    <p className="font-semibold">Draft v0.1 — for institutional review only. Not effective.</p>
    <p>Samanjasya Arbitration, Mediation &amp; ODR Council proposes to process applicant information solely for empanelment and related institutional administration.</p>
    <h2 className="text-xl font-bold">Information and purposes</h2>
    <p>Contact and identity details, professional qualifications, experience, references, uploaded documents and acceptance records may be processed for application evaluation, verification, assessment, training, panel administration and compliance with applicable law.</p>
    <h2 className="text-xl font-bold">Access and protection</h2>
    <p>Access is proposed to be restricted to authorised personnel and necessary service providers subject to appropriate confidentiality and security safeguards. Any legally required disclosure will be handled in accordance with applicable law.</p>
    <h2 className="text-xl font-bold">Retention and applicant rights</h2>
    <p>Retention periods, deletion procedures, grievance officer details and the applicable process for access, correction, erasure and withdrawal of consent must be approved before this notice becomes effective. Withdrawal may affect the ability to process an application.</p>
    <h2 className="text-xl font-bold">Contact</h2>
    <p>For institutional enquiries: <a className="underline" href="mailto:contact@samanjasya.com">contact@samanjasya.com</a>.</p>
    <p className="border-t pt-4">This preview does not accept applications. Do not provide real personal information or documents.</p>
  </main></>;
}
