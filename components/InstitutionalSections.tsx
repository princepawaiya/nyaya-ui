import Image from "next/image";
import Link from "next/link";
import { boardMembers } from "./institutional-data";

export function RulesApprovalPhoto() {
  return (
    <figure className="sam-approval sam-pane">
      <Image src="/institutional/approval-of-rules.webp" alt="Approval of Arbitration and Mediation Rules of Samanjasya ODR by Hon’ble Justice Ashok Bhushan, Former Judge, Supreme Court of India and Former Chairperson, National Company Law Appellate Tribunal" width={1536} height={1024} unoptimized sizes="(max-width: 640px) 100vw, 960px" className="sam-approval-image" />
      <figcaption className="sam-approval-caption">
        <h3>Approval of Arbitration &amp; Mediation Rules</h3>
        <p>Hon’ble Justice Ashok Bhushan, Former Judge, Supreme Court of India and Former Chairperson, National Company Law Appellate Tribunal, with Mr. Prince Pawaiya, Founder, Samanjasya ODR.</p>
        <Link href="/advisory-board#bhushan" className="sam-text-link">Read the message from Justice Ashok Bhushan →</Link>
      </figcaption>
    </figure>
  );
}

export function AdvisoryBoard({compact=false}:{compact?:boolean}) {
  return <section aria-labelledby="advisory-board-title" className="sam-public-section" id="advisory-board">
    {compact?<h2 id="advisory-board-title" className="sam-display-title">Advisory Board</h2>:<h1 id="advisory-board-title" className="sam-display-title">Advisory Board</h1>}
    <div className={compact?"sam-board-grid":"sam-board-grid sam-board-expanded"}>
      {boardMembers.map(member=><article key={member.id} className="sam-pane sam-board-card" id={!compact?member.id:undefined}>
        <div className="sam-board-header">
          <Image src={member.image} alt={member.name} width={member.width} height={member.height} unoptimized sizes="(max-width: 600px) 86px, 120px" className="sam-portrait" />
          <div><h3>{member.name}</h3><p>{member.role}</p>
            {compact&&<Link className="sam-text-link" href={"/advisory-board#"+member.id}>{member.id==="bhushan"?"Read message":"View profile & message"} →</Link>}
          </div>
        </div>
        {!compact&&<div className="sam-profile-copy">
          {"message" in member?<details open className="sam-message">
            <summary>Message from Justice Ashok Bhushan</summary>
            {member.message.map((paragraph,i)=><p key={i}>{paragraph}</p>)}
            <p><strong>Justice Ashok Bhushan</strong><br/>Former Judge, Supreme Court of India<br/>Member, Advisory Board — Samanjasya ODR</p>
          </details>:<>
            <h4>Profile</h4><p>{member.bio}</p>
            <a className="sam-text-link" href={member.source} target="_blank" rel="noopener noreferrer">Official institutional profile ↗</a>
            {"universityMessage" in member&&<div className="sam-message">
              <h4>{member.id==="bajpai"?"Vice-Chancellor’s published university message":"Registrar’s published university message"}</h4>
              <p>{member.universityMessage}</p><p className="sam-muted">Summary of the published university message, not a Samanjasya-specific statement.</p>
              <a className="sam-text-link" href="https://nludelhi.ac.in/" target="_blank" rel="noopener noreferrer">Read the official university message ↗</a>
            </div>}
            <p className="sam-muted">Samanjasya ODR message: awaiting approved institution-specific message.</p>
          </>}
        </div>}
      </article>)}
    </div>
  </section>;
}

export function AboutSamanjasya() {
  return <section className="sam-public-section" aria-labelledby="about-title">
    <h1 id="about-title" className="sam-display-title">About Us</h1>
    <div className="sam-pane sam-copy">
      <p><strong>Samanjasya ODR</strong> is an institutional arbitration, mediation, and online dispute resolution (ODR) institution working in collaboration with <strong>National Law University, Delhi</strong>, and incubated under the aegis of NLU Delhi Foundation.</p>
      <p>The platform aims to build a structured, technology-enabled and institutionally governed dispute resolution ecosystem in India, with a focus on efficiency, accessibility, and integrity of proceedings. Applicants seeking empanelment as Arbitrators shall be required to undergo and successfully clear an objective assessment based on arbitration law, institutional rules, and dispute resolution principles, as part of the empanelment process.</p>
      <div className="sam-action-row"><Link className="sam-button" href="/advisory-board">Advisory Board</Link><Link className="sam-button" href="/legal-framework">Institutional framework</Link></div>
    </div>
  </section>;
}

export function ContactSamanjasya() {
  return <section className="sam-public-section" aria-labelledby="contact-title">
    <h1 id="contact-title" className="sam-display-title">Contact Us</h1>
    <div className="sam-pane sam-copy">
      <h2>Samanjasya Arbitration Mediation &amp; ODR Council</h2>
      <address>514, Academic Block, National Law University, Delhi,<br/>Dwarka, Sector - 14, New Delhi - 110078</address>
      <p><a className="sam-text-link" href="mailto:contact@samanjasya.com">contact@samanjasya.com</a><br/><a className="sam-text-link" href="mailto:empanelment@samanjasya.com">empanelment@samanjasya.com</a><br/><a className="sam-text-link" href="tel:+918796935163">+91 87969 35163</a></p>
      <a className="sam-text-link" href="https://www.samanjasya.com" target="_blank" rel="noopener noreferrer">www.samanjasya.com ↗</a>
    </div>
  </section>;
}

export function DigitalConcierge() {
  return <aside className="sam-pane sam-concierge" aria-label="Digital Concierge">
    <h3>Digital Concierge</h3>
    <p className="sam-muted">Application guidance</p>
    <details><summary>Documents to prepare</summary><p>Photograph, CV, qualification certificates, writing sample or award, and two references. A CV is required.</p></details>
    <details><summary>Assessment and eligibility</summary><p>The practice test contains 20 questions in 20 minutes. Official assessment is subject to institutional authorization. <Link href="/eligibility" className="sam-text-link">View eligibility</Link>.</p></details>
    <details><summary>Save and resume</summary><p>Use Save Draft (This Session) or, if available, Save Draft for Later with the approved privacy acknowledgement. Documents are not stored with saved drafts. Keep your private access code secure.</p></details>
    <details><summary>Need assistance?</summary><p><Link href="/contact" className="sam-text-link">Contact Samanjasya ODR</Link> for application-specific questions. Do not share your access code.</p></details>
  </aside>;
}

export function ApplicationJourney() {
  return <aside className="sam-journey" aria-label="Empanelment journey">
    <h2>Empanelment journey</h2>
    {["Application & documents","Institutional scrutiny","Official assessment when authorized","Institutional decision"].map((label,i)=><div key={label} className="sam-journey-step"><span aria-hidden="true">{i+1}</span><p>{label}</p></div>)}
  </aside>;
}
