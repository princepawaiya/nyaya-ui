"use client";

import ApplicantRecovery from "./applicant-recovery";
import React, { useState, useEffect } from "react";
import { fetchPolicyVersions, sendApplication, buildApplicationBody, isSelectedDocument, type PolicyVersions } from "@/lib/application-client";

import {documentCategories} from "@/lib/application-validation";
import { motion } from "framer-motion";

import {

  CalendarDays,
  ArrowRight,

  CheckCircle2,

  Clock,

  FileText,

  CreditCard,

  User,

  ShieldCheck,

} from "lucide-react";

import { useRouter } from "next/navigation";

import { ArrowLeft } from "lucide-react";

import Navbar from "@/components/Navbar";
import { AdvisoryBoard, ApplicationJourney, DigitalConcierge, RulesApprovalPhoto } from "@/components/InstitutionalSections";

import { ReactNode, ElementType } from "react";

type FormDataType = Record<string, any>;

type SectionProps = {
  icon: ElementType;
  title: string;
  children: ReactNode;
  active?: boolean;
};

const Section = ({ icon: Icon, title, children, active = true }: SectionProps) => {
  return (
    <div hidden={!active} className="sam-pane sam-form-section bg-white border rounded-2xl shadow-sm p-6 mb-8">
      <div className="flex items-center gap-3 mb-6">
        <div className="h-10 w-10 rounded-full bg-[#F7F2E8] flex items-center justify-center">
          <Icon className="text-[#0F1E3D]" size={20} />
        </div>
        <h3 className="text-xl font-bold text-[#0F1E3D]">{title}</h3>
      </div>
      {children}
    </div>
  );
};

type InputProps = {
  name: string;
  placeholder?: string;
  type?: string;
  value?: any;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
};

const Input = ({
  name,
  placeholder,
  type = "text",
  value,
  onChange,
}: InputProps) => {
  return (
    <input
      name={name}
      type={type}
      placeholder={placeholder}
      aria-label={placeholder || name}
      value={value ?? ""}
      onChange={onChange}
      className="w-full p-3 border border-gray-200 rounded-lg"
    />
  );
};

// Keep the value empty until the applicant explicitly selects a date.
// A native date input is retained for keyboard and assistive-technology access.
const DateField = ({name,label,value,onChange}:{name:string;label:string;value?:string;onChange:(e:React.ChangeEvent<HTMLInputElement>)=>void}) => {
  const ref=React.useRef<HTMLInputElement>(null);
  const selected=typeof value==="string"?value:"";
  return <div className="relative w-full">
    <input ref={ref} id={name} name={name} type="date" aria-label={label} value={selected} onChange={onChange}
      className={"w-full min-h-[46px] p-3 border border-gray-200 rounded-lg bg-white "+(!selected?"text-transparent focus:text-[#0F1E3D]":"text-[#0F1E3D]")}/>
    {!selected&&<span aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-sm text-slate-500 bg-white pr-2">{label}</span>}
    <button type="button" aria-label={"Open calendar: "+label} className="absolute right-2 top-1/2 -translate-y-1/2 bg-white text-[#0F1E3D] rounded p-2" onClick={()=>{const el=ref.current;if(!el)return;try{if(typeof el.showPicker==="function"){el.showPicker();return;}}catch{}el.focus();el.click();}}>
      <CalendarDays size={18} aria-hidden="true"/>
    </button>
  </div>;
};

type SelectProps = {

  name?: string;

  value?: any;

  onChange?: (e: React.ChangeEvent<HTMLSelectElement>) => void;

  children: ReactNode;

};

const Select = ({ name, value, onChange, children }: SelectProps) => {
  return (
    <select
      name={name}
      aria-label={name?.replace(/([A-Z])/g, " $1")}
      value={value ?? ""}
      onChange={onChange}
      className="w-full p-3 border border-gray-200 rounded-lg bg-white"
    >
      {children}
    </select>
  );
};

export default function SamanjasyaEmpanelmentUI() {

  const [screen, setScreen] = useState("landing");
  const [sectionStep,setSectionStep] = useState(0);
  const [showAllSections,setShowAllSections] = useState(false);
  const sectionTitles = ["Personal Details","Professional Information","Arbitration Experience","Areas of Expertise","Upload Documents","Declaration & Consent"];
  function goToSection(index:number) {
    setSectionStep(Math.max(0,Math.min(sectionTitles.length-1,index)));
    setShowAllSections(false);
    document.getElementById("application-navigation")?.scrollIntoView({block:"start",behavior:"instant"});
  }
  function navigateHome(hash?:string) {
    setScreen("landing");
    if(hash)requestAnimationFrame(()=>document.getElementById(hash)?.scrollIntoView({block:"start",behavior:"instant"}));
    else window.scrollTo(0,0);
  }
  const [submissionOpen, setSubmissionOpen] = useState(false);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [submitMessage, setSubmitMessage] = useState("");
  const [receipt, setReceipt] = useState<{reference:string;acceptedAt:string;trackingCode:string;documentCount:number;displayReference?:string}|null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [revisionRequest,setRevisionRequest]=useState("");
  useEffect(() => { let active=true; fetch("/api/applications/submit",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(r=>{if(active)setSubmissionOpen(r?.available===true);}).catch(()=>{});return()=>{active=false;}; },[]);
  const [hasDraft, setHasDraft] = useState(false);
  const [draftToken, setDraftToken] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [draftMessage, setDraftMessage] = useState("");
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftPrivacyAcknowledged, setDraftPrivacyAcknowledged] = useState(false);
  const [draftService, setDraftService] = useState(false);
  const [statusResult, setStatusResult] = useState("");
  const [revision,setRevision]=useState<{reference:string;code:string;documents:string[];correction?:{scope:{fields:string[];documents:string[]};message:string}}|null>(null);
  const [statusDetails,setStatusDetails]=useState<{correction?:{active:{state:string;scope:{fields:string[];documents:string[]};message:string}|null;events:{event:string;message:string;recordedAt:string}[]};observations?:{message:string;recorded_at:string}[];documents?:string[];certificateAvailable?:boolean;canUpload?:boolean;examination?:{state:string;attemptNumber:number}}|null>(null);
  const [trackingReference,setTrackingReference]=useState("");
  const [trackingAvailable,setTrackingAvailable]=useState(false);
  const [emailTracking,setEmailTracking]=useState(false);
  const [emailMode,setEmailMode]=useState(false);
  const [trackingEmail,setTrackingEmail]=useState("");
  const [emailConsent,setEmailConsent]=useState(false);
  async function requestEmailRecovery(){
    if(draftBusy||!emailConsent||!policies||!trackingEmail.trim())return;
    setDraftBusy(true);setStatusDetails(null);setStatusResult("");
    try{const r=await fetch("/api/applicant/status",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"request_recovery",email:trackingEmail,consent:emailConsent,privacyHash:policies.privacy.sha256}),cache:"no-store"});if(!r.ok)throw Error();setDraftMessage("If the submitted email is eligible, the institution will review the request.");}
    catch{setDraftMessage("Request unavailable. Please try again later.");}finally{setDraftBusy(false);}
  }
  useEffect(()=>{fetch("/api/applicant/status",{cache:"no-store"}).then(r=>r.json()).then(r=>{setTrackingAvailable(r.available===true);setEmailTracking(r.emailTracking===true);}).catch(()=>{});},[]);
  async function trackApplication(){if(draftBusy)return;setDraftBusy(true);setStatusResult("");setStatusDetails(null);setDraftMessage("");try{const r=await fetch("/api/applicant/status",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(emailTracking&&emailMode?{email:trackingEmail,code:accessCode.trim(),consent:emailConsent,privacyHash:policies?.privacy.sha256}:{reference:trackingReference,code:accessCode}),cache:"no-store"});const v=await r.json();if(!r.ok||v.ok!==true)throw Error("Application unavailable. Check your reference and private tracking code.");if(typeof v.internalReference!=="string"||
 !/^SAM-[0-9]{4}-(?:[0-9A-F-]{36}|[A-Z0-9]{1,24}-[0-9]{3,12})$/.test(v.internalReference))
 throw Error("Application reference unavailable.");
 setTrackingReference(v.internalReference);
 setStatusResult(v.status);
 setStatusDetails(v);}catch(e){setDraftMessage(e instanceof Error?e.message:"Tracking unavailable.");}finally{setDraftBusy(false);}}
  useEffect(() => { let active=true; fetch("/api/applicant/draft",{cache:"no-store"}).then(r=>r.json()).then(r=>{if(active)setDraftService(r.available===true);}).catch(()=>{});return()=>{active=false;}; },[]);
  async function draftRequest(action:string,token:string,data?:Record<string,unknown>){
    const response=await fetch("/api/applicant/draft",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,token,data,privacyAcknowledged:draftPrivacyAcknowledged,privacySha256:policies?.privacy.sha256}),cache:"no-store"});
    const result=await response.json();
    if(!response.ok||result.ok!==true)throw Error("Unable to access draft. Check your access code or try again later.");
    return result;
  }
  async function persistDraft(){
    if(draftBusy||!policies||!draftPrivacyAcknowledged)return;
    setDraftBusy(true);setDraftMessage("");
    try{
      const data=Object.fromEntries(Object.entries(formData).filter(([k,v])=>!["declarationTruth","declarationDiscretion","declarationConsent","rulesAccepted"].includes(k)&&(typeof v==="string"||Array.isArray(v))));
      const result=await draftRequest(draftToken?"save":"create",draftToken,data);
      if(result.token)setDraftToken(result.token);
      setHasDraft(true);setDraftMessage("Draft details saved. Keep your private access code safe. Documents must be selected again when resuming on another device.");
    }catch(e){setDraftMessage(e instanceof Error?e.message:"Unable to save draft.");}finally{setDraftBusy(false);}
  }
  async function removeDraft(){
    if(draftBusy||!draftToken||!window.confirm("Permanently delete this saved draft?"))return;
    setDraftBusy(true);setDraftMessage("");
    try{await draftRequest("delete",draftToken);setDraftToken("");setFormData({industries:[]});setOtherIndustry(false);setHasDraft(false);setDraftPrivacyAcknowledged(false);setScreen("landing");}
    catch(e){setDraftMessage(e instanceof Error?e.message:"Unable to delete draft.");}finally{setDraftBusy(false);}
  }
  async function resumeDraft(){
    if(draftBusy)return;setDraftBusy(true);setDraftMessage("");setStatusResult("");
    try{
      const token=accessCode.trim();const result=await draftRequest("resume",token);
      if(result.status==="draft"&&screen==="status"){setStatusResult("Draft — not submitted");return;}
      if(result.status==="draft"){setFormData({...result.data,industries:result.data.industries??[]});setOtherIndustry(Boolean(result.data.otherIndustry));setDraftToken(token);setAccessCode("");setHasDraft(true);setScreen("apply");setDraftMessage("Draft restored. Please select your documents again and confirm the declarations before submitting.");}
      else{setStatusResult(result.status==="submitted"?"Submitted — "+result.reference:"Status unavailable");}
    }catch(e){setDraftMessage(e instanceof Error?e.message:"Unable to access application.");}finally{setDraftBusy(false);}
  }

  const router = useRouter();

  const [otherIndustry, setOtherIndustry] = useState(false);

  const [formData, setFormData] = useState<FormDataType>({
    industries: [],
  });

  const [policies, setPolicies] = useState<PolicyVersions | null>(null);
  useEffect(() => {
    let active = true;
    fetchPolicyVersions().then(value => { if (active) { setPolicies(value); setDraftPrivacyAcknowledged(false); setFormData(prev => ({...prev, rulesAccepted:false, declarationConsent:false})); } }).catch(() => { if (active) setPolicies(null); });
    return () => { active = false; };
  }, []);
  const missingSubmissionFields = [
    ...(["declarationTruth","declarationDiscretion","declarationConsent","rulesAccepted"].filter(key=>formData[key]!==true).map(key=>({declarationTruth:"Truth declaration",declarationDiscretion:"Institutional discretion declaration",declarationConsent:"Privacy consent",rulesAccepted:"Empanelment Rules acceptance"}[key]??key))),
    ...(["firstName","lastName","email","phone","declarationName","declarationDate"].filter(key=>!String(formData[key]??"").trim()).map(key=>({firstName:"First name",lastName:"Last name",email:"Email",phone:"Phone",declarationName:"Declaration full name",declarationDate:"Declaration date — select a date explicitly"}[key]??key)))
  ];
  if(!isSelectedDocument(formData.cv)&&!revision?.documents.includes("cv"))missingSubmissionFields.push("CV — select your document");
  const selectedDocuments=documentCategories.filter(k=>isSelectedDocument(formData[k]));
  const accepted=missingSubmissionFields.length===0;

  const handleChange = (name: string, value: any) => {
    if(revision?.correction&&!revision.correction.scope.fields.includes(name)&&!revision.correction.scope.documents.includes(name)&&!["declarationName","declarationDate","declarationTruth","declarationDiscretion","rulesAccepted","declarationConsent"].includes(name))return;
    setFormData((prev: any) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleApplicationSubmit = async () => {
    if (!["apply","preview"].includes(screen) || submitBusy || uncertain) return;
    if (!accepted) {setSubmitMessage("Please complete: "+missingSubmissionFields.join("; ")+".");return;}
    if (!submissionOpen) {setSubmitMessage("Live submissions are currently unavailable. Your application has not been submitted.");return;}
    if (!policies) {setSubmitMessage("Approved policies are unavailable.");return;}
    const requestId=crypto.randomUUID();
    setScreen("preview");window.scrollTo(0,0);
    setSubmitBusy(true);setSubmitMessage("Uploading documents and performing security screening. Please keep this page open.");
    if(revision)setRevisionRequest(requestId);
    try {
      const values={...formData};
      if(!otherIndustry&&(!revision?.correction||revision.correction.scope.fields.includes("otherIndustry")))delete values.otherIndustry;
      const result=revision?await (async()=>{const {body}=await buildApplicationBody(values,policies);const r=await fetch("/api/applicant/revision",{method:"POST",headers:{"x-application-reference":revision.reference,"x-application-code":revision.code,"x-request-id":requestId},body});const j=await r.json();if(r.status===400&&Array.isArray(j.errors))return {validationErrors:j.errors};if(!r.ok||!j.ok||j.reference!==revision.reference)throw Error();return j;})():await sendApplication(values,policies,requestId);
      if(result.validationErrors){setSubmitMessage(result.validationErrors.join("; "));return;}
      setRevision(null);
      setReceipt(result);setHasDraft(false);setScreen("confirmation");window.scrollTo(0,0);
    }catch{
      setUncertain(true);
      setSubmitMessage("Submission could not be confirmed. Do not retry. Contact the institution with request ID: "+requestId);
    }finally{setSubmitBusy(false);}
  };

  return (

    <div className="sam-portal min-h-screen font-sans">

      {/* ✅ IAMC STYLE NAVBAR */}

      <Navbar onNavigateHome={navigateHome}/>
      {screen === "confirmation" && (
        <section className="sam-pane sam-inset max-w-2xl mx-auto p-8 my-12 bg-white border rounded-2xl text-center">
          <CheckCircle2 className="mx-auto mb-4 text-[#0F1E3D]" size={48} />
          <h1 className="text-2xl font-bold">{receipt?"Application received":"Demo application completed"}</h1>
          <p className="mt-4">{receipt?`Application reference: ${receipt.displayReference||receipt.reference}. Receipt does not constitute empanelment.`:"Your declarations have been checked in this browser only. No application or document has been submitted or recorded."}</p>
          {receipt?.displayReference&&
        <p className="mt-2 text-sm">
          Internal tracking reference: {receipt.reference}
        </p>}
        {receipt&&<button type="button" className="cursor-pointer underline mt-3" onClick={()=>{setTrackingReference(receipt.reference);setAccessCode(receipt.trackingCode);setStatusResult("");setStatusDetails(null);setScreen("status");}}>View Application Status</button>}{receipt&&<p className="mt-3 font-semibold">Documents received and security screened: {receipt.documentCount}</p>}{receipt&&<div className="mt-4 text-left"><p className="font-semibold">Private tracking code</p><input readOnly value={receipt.trackingCode} className="w-full border rounded p-2" aria-label="Private tracking code"/><p className="text-sm">Save this code securely now. It is needed with your application reference to track your application and is not recoverable from this page later.</p></div>}
          <button className="mt-6 px-6 py-3 rounded-xl bg-[#0F1E3D] text-white" onClick={() => { setFormData({industries: []}); setOtherIndustry(false); setReceipt(null); setRevision(null); setDraftToken(""); setDraftPrivacyAcknowledged(false); setScreen("landing"); }}>Return to portal</button>
        </section>
      )}
      {screen === "landing" && (
        <>
          {/* 🔥 Samanjasya ODR-LEVEL ANNOUNCEMENT BANNER */}

          <section className="sam-hero text-white">

            <div className="sam-hero-inner relative max-w-7xl mx-auto px-6 py-16">

              {/* CENTER CONTENT */}

              <div className="sam-hero-content max-w-3xl">

                <div className="flex flex-col md:flex-row items-center justify-center gap-3 text-xs md:text-sm uppercase tracking-widest mb-4 opacity-90">

                  <span>Samanjasya ODR</span>

                  <span className="hidden md:inline">•</span>

                  <span>In collaboration with National Law University, Delhi · Incubated under the aegis of NLU Delhi Foundation</span>

                </div>

                <h1 className="text-4xl md:text-6xl font-extrabold tracking-wide">

                  Join Samanjasya ODR as a Neutral

                </h1>

                <p className="mt-4 text-base md:text-lg font-medium opacity-95">

                  Empanelment of Arbitrators

                </p>

                <p className="mt-2 text-sm md:text-base opacity-85 leading-relaxed">

                  Applications are invited from eligible professionals for empanelment as Arbitrators under the institutional arbitration and online dispute resolution (ODR) framework of Samanjasya ODR.

                </p>

                <div className="mt-6 flex flex-col md:flex-row justify-center items-center gap-4 text-sm">

                  <div className="px-4 py-2 bg-white/10 border border-white/20 rounded-full">

                    {submissionOpen?"Applications Open":"Applications Not Open — Demonstration Only"}

                  </div>

                  <div className="px-4 py-2 bg-white/10 border border-white/20 rounded-full">

                    Assessment-Based Empanelment

                  </div>

                  <div className="px-4 py-2 bg-white/10 border border-white/20 rounded-full">

                    ODR & Institutional Arbitration

                  </div>

                </div>

                <div className="mt-8 flex justify-center gap-4 flex-wrap">

                  <button

                    onClick={() => { setRevision(null);setHasDraft(true); setScreen("apply"); }}

                    className="px-6 py-3 bg-white text-[#0F1E3D] font-semibold rounded-xl shadow-md hover:scale-105 transition"

                  >

                    Apply for Empanelment

                  </button>
                  <button disabled={!hasDraft&&!draftService} onClick={() => {setDraftMessage("");setScreen(hasDraft?"apply":"resume");}} className="px-6 py-3 border border-white text-white rounded-xl disabled:opacity-50">Resume Saved Draft</button>
                  <button disabled={!trackingAvailable} onClick={()=>{setDraftMessage("");setStatusResult("");setStatusDetails(null);setAccessCode("");setTrackingReference("");setScreen("status");}} className="px-6 py-3 border border-white text-white rounded-xl disabled:opacity-50">View Application Status</button>

                  <button

                    onClick={() => router.push("/legal-framework")}

                    className="px-6 py-3 border border-white text-white rounded-xl hover:bg-white/10 transition"

                  >

                    View Framework

                  </button>
                   <a

                    href={policies?.rules.url ?? "/empanelment-rules-2026.pdf"}

                    target="_blank"

                    className="px-6 py-3 border border-white text-white rounded-xl hover:bg-white/10 transition"

                  >

                    View Empanelment Rules

                  </a>

                   <a

                    href="/odr-rules-2026.pdf"

                    target="_blank"

                    className="px-6 py-3 border border-white text-white rounded-xl hover:bg-white/10 transition"

                  >

                    View Samanjasya ODR - ADR ODR Rules 2026

                  </a>

                </div>
                <p className="mt-4 text-sm opacity-90">{submissionOpen?"Review the approved policies before submitting your application.":"Demonstration only. Live submissions are not yet available. Use fictional information only."}</p>
                </div>
                <ApplicationJourney/>
              </div>

          </section>

          <section id="institutional-rules" className="sam-public-section max-w-7xl mx-auto px-6 py-12">
            <h2 className="text-3xl font-bold mb-6">Institutional Rules &amp; Governance</h2>
            <div className="grid md:grid-cols-3 gap-5">
              {[
                ["Empanelment Rules, 2026", policies?.rules.url ?? "/empanelment-rules-2026.pdf"],
                ["Arbitration, Mediation & ODR Rules, 2026", "/odr-rules-2026.pdf"],
                ["Governance Council Rules, 2026", "/governance-council-rules-2026.pdf"],
              ].map(([title, url]) => (
                <article key={url} className="bg-white border border-[#E6DFCF] rounded-xl p-6">
                  <FileText size={24} className="text-[#0F1E3D] mb-4" />
                  <h3 className="font-bold mb-4">{title}</h3>
                  <div className="flex flex-wrap gap-4 text-sm font-semibold">
                    <a href={url} target="_blank" rel="noopener noreferrer" className="underline">View PDF</a>
                    <a href={url} download className="underline">Download PDF</a>
                  </div>
                </article>
              ))}
            </div>
            <RulesApprovalPhoto/>
          </section>

          {/* HERO */}
          <section className="max-w-7xl mx-auto px-6 pt-20 pb-16 grid md:grid-cols-2 gap-12 items-center">
            <motion.div initial={false}>

              <h2 className="text-5xl font-extrabold text-[#0F1E3D]">
                Empanelment of Arbitrators
              </h2>

              <p className="mt-6 text-lg text-gray-700 leading-relaxed max-w-xl">
                <strong>Samanjasya ODR</strong> is an institutional arbitration, mediation, and online dispute resolution (ODR) institution working in collaboration with 
                <strong> National Law University, Delhi</strong>, and incubated under the aegis of NLU Delhi Foundation.
              </p>

              <p className="mt-4 text-gray-600 max-w-xl">
                The platform aims to build a structured, technology-enabled and institutionally governed dispute resolution ecosystem in India, with a focus on efficiency, accessibility, and integrity of proceedings.
                Applicants seeking empanelment as Arbitrators shall be required to undergo and successfully clear an objective assessment based on arbitration law, institutional rules, and dispute resolution principles, as part of the empanelment process.
              </p>

              <div className="mt-6 text-gray-700 max-w-xl">
                <p className="font-semibold text-[#0F1E3D] mb-2">
                  Empanelment Assessment Overview
                </p>

                <ul className="list-disc pl-5 space-y-1 text-sm">
                  <li>Duration: 20 Minutes</li>
                  <li>Format: Objective (MCQs)</li>
                  <li>Total Questions: 20</li>
                  <li>Qualifying Criteria: Minimum 16 correct responses</li>
                  <li>Application and assessment: Free until further notice</li>
                </ul>
              </div>

              <div className="mt-10 flex flex-wrap gap-4">
                <button
                  onClick={() => { setHasDraft(true); setScreen("apply"); }}
                  className="px-6 py-3 bg-gradient-to-r from-[#0F1E3D] to-[#1B2C52] text-white rounded-xl flex items-center gap-2"
                >
                  Apply for Empanelment <ArrowRight size={16} />
                </button>

                <button
                  onClick={() => router.push("/legal-framework")}
                  className="px-6 py-3 border border-[#0F1E3D] text-[#0F1E3D] rounded-xl"
                >
                  View Framework
                </button>
              </div>
            </motion.div>

            {/* INFO */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                { icon: Clock, title: "20 Minutes" },
                { icon: FileText, title: "20 MCQs" },
                { icon: CheckCircle2, title: "16 Required" },
                { icon: CheckCircle2, title: "Free Application" },
              ].map((item, i) => (
                <div key={i} className="bg-white p-6 rounded-xl border">
                  <item.icon className="text-[#0F1E3D]" />
                  <h3 className="mt-4 font-bold">{item.title}</h3>
                </div>
              ))}
            </div>
          </section>

          {/* EXPLORE */}
          <section className="py-16 border-y px-4 sm:px-6">
            <div className="max-w-5xl mx-auto text-center">
              <h2 className="text-3xl font-bold text-[#0F1E3D] mb-10">
                Explore Samanjasya ODR
              </h2>

              <div className="grid md:grid-cols-3 gap-8">
                <div className="bg-white p-6 border rounded-xl">
                  <button onClick={() => router.push("/why-nyaya-mandal")}>
                    Why Samanjasya ODR →
                  </button>
                </div>

                <div className="bg-white p-6 border rounded-xl">
                  <button onClick={() => router.push("/legal-framework")}>
                    Legal Framework →
                  </button>
                </div>

                <div className="bg-white p-6 border rounded-xl">
                  <button onClick={() => router.push("/eligibility")}>
                    Eligibility →
                  </button>
                </div>
              </div>
            </div>
          </section>
          <AdvisoryBoard compact/>
          <div className="sam-public-section"><DigitalConcierge/></div>
          </>
          )}

      {screen === "apply" && (
        <section className="sam-application max-w-7xl mx-auto px-4 sm:px-6 py-8">

        {/* APPLY */}

          {/* HEADER */}
          <div className="mb-6">
            <button
              onClick={() => {if(revision){setRevision(null);setFormData({industries:[]});setScreen("status");}else setScreen("landing");}}
              className="flex items-center gap-2 text-sm text-gray-600 hover:text-[#0F1E3D]"
            >
              <ArrowLeft size={16} />
              Back
            </button>
          </div>
          <div className="mb-10">
            <p className="text-sm text-gray-500">Online Application Form</p>
            <h2 className="text-4xl font-bold text-[#0F1E3D] mt-2">
              Arbitrator Empanelment Application
            </h2>
            <p className="text-gray-600 mt-4 max-w-3xl">
              Please complete all required details. Submission of this application does not guarantee empanelment. Samanjasya ODR reserves the right to evaluate, classify, or reject applications.
            </p>
          </div>

          {revision?.correction&&<section className="border rounded-xl p-4 mb-5 bg-white"><h3 className="font-bold">Requested corrections only</h3><p className="whitespace-pre-wrap">{revision.correction.message}</p><p>Fields: {revision.correction.scope.fields.join(", ")||"None"}</p><p>Documents: {revision.correction.scope.documents.join(", ")||"None"}</p><p className="text-sm">Other fields are protected. Review the declarations again. Original uploads are retained.</p></section>}
          <div className="sam-application-layout">
          <aside className="sam-steps sam-pane" id="application-navigation" aria-label="Application sections">
            <div className="sam-step-summary">
              <strong>{showAllSections?"All six sections":"Section "+(sectionStep+1)+" of 6"}</strong>
              <button type="button" className="sam-text-link" aria-pressed={showAllSections} onClick={()=>setShowAllSections(v=>!v)}>{showAllSections?"Guided view":"Show all sections"}</button>
            </div>
            <progress aria-label="Current section" max={6} value={showAllSections?6:sectionStep+1}/>
            <nav className="sam-step-list" aria-label="Jump to application section">
              {sectionTitles.map((title,index)=><button type="button" key={title} aria-current={!showAllSections&&sectionStep===index?"step":undefined} className={!showAllSections&&sectionStep===index?"sam-step-current":""} onClick={()=>goToSection(index)}><span aria-hidden="true">{index+1}</span>{title}</button>)}
            </nav>
          </aside>
          <div className="sam-application-main">
          {/* PERSONAL DETAILS */}
          <Section icon={User} title="1. Personal Details" active={showAllSections||sectionStep===0}>
            <div className="grid md:grid-cols-3 gap-5">
              <Select
                name="title"
                value={formData.title}
                onChange={(e) => handleChange("title", e.target.value)}
              >
                <option value="">Title</option>
                <option>Mr.</option>
                <option>Ms.</option>
                <option>Dr.</option>
                <option>Prof.</option>
                <option>Retd. Justice</option>
              </Select>

              <Input name="firstName" placeholder="First Name *"
                value={formData.firstName}
                onChange={(e) => handleChange("firstName", e.target.value)}
              />

              <Input name="lastName" placeholder="Last Name *"
                value={formData.lastName}
                onChange={(e) => handleChange("lastName", e.target.value)}
              />

              <DateField name="dob" label="Enter Date of Birth"
                value={formData.dob}
                onChange={(e) => handleChange("dob", e.target.value)}
              />

              <Input name="nationality" placeholder="Nationality *"
                value={formData.nationality}
                onChange={(e) => handleChange("nationality", e.target.value)}
              />

              <Input name="phone" placeholder="Mobile Number *"
                value={formData.phone}
                onChange={(e) => handleChange("phone", e.target.value)}
              />

              <Input name="email" type="email" placeholder="Email Address *"
                value={formData.email}
                onChange={(e) => handleChange("email", e.target.value)}
              />

              <Input name="city" placeholder="City"
                value={formData.city}
                onChange={(e) => handleChange("city", e.target.value)}
              />

              <Input name="state" placeholder="State"
                value={formData.state}
                onChange={(e) => handleChange("state", e.target.value)}
              />
            </div>
          </Section>

          {/* PROFESSIONAL DETAILS */}
          <Section icon={FileText} title="2. Professional Information" active={showAllSections||sectionStep===1}>
            <div className="grid md:grid-cols-2 gap-5">
              <Input name="designation" placeholder="Current Designation *"
                value={formData.designation}
                onChange={(e) => handleChange("designation", e.target.value)}
              />

              <Input name="organisation" placeholder="Organisation / Firm *"
                value={formData.organisation}
                onChange={(e) => handleChange("organisation", e.target.value)}
              />

              <Input name="experience" type="number" placeholder="Years of Experience *"
                value={formData.experience}
                onChange={(e) => handleChange("experience", e.target.value)}
              />

              <Input name="specialization" placeholder="Area of Specialization"
                value={formData.specialization}
                onChange={(e) => handleChange("specialization", e.target.value)}
              />
            </div>

            <div className="mt-5">
              <textarea
                className="w-full min-h-[120px] p-3 border rounded-lg"
                value={formData.experienceSummary || ""}
                onChange={(e) => handleChange("experienceSummary", e.target.value)}
                placeholder="Professional Experience Summary (Max 500 words)" aria-label="Professional Experience Summary (Max 500 words)"
              />
            </div>
          </Section>

          {/* ARBITRATION EXPERIENCE */}
          <Section icon={CheckCircle2} title="3. Arbitration Experience" active={showAllSections||sectionStep===2}>
            <div className="grid md:grid-cols-3 gap-5">
              <Input
                name="totalArbitrations"
                type="number"
                placeholder="Total Arbitrations Handled"
                value={formData.totalArbitrations}
                onChange={(e) => handleChange("totalArbitrations", e.target.value)}
              />

              <Input
                name="soleArbitrator"
                type="number"
                placeholder="Cases as Sole Arbitrator"
                value={formData.soleArbitrator}
                onChange={(e) => handleChange("soleArbitrator", e.target.value)}
              />

              <Input
                name="coArbitrator"
                type="number"
                placeholder="Cases as Co-Arbitrator"
                value={formData.coArbitrator}
                onChange={(e) => handleChange("coArbitrator", e.target.value)}
              />

              <Input
                name="presidingArbitrator"
                type="number"
                placeholder="Cases as Presiding Arbitrator"
                value={formData.presidingArbitrator}
                onChange={(e) => handleChange("presidingArbitrator", e.target.value)}
              />

              <Input
                name="awardsIssued"
                type="number"
                placeholder="Awards Issued"
                value={formData.awardsIssued}
                onChange={(e) => handleChange("awardsIssued", e.target.value)}
              />

              <Input
                name="casesAsCounsel"
                type="number"
                placeholder="Cases as Counsel"
                value={formData.casesAsCounsel}
                onChange={(e) => handleChange("casesAsCounsel", e.target.value)}
              />
            </div>

            <div className="mt-5 grid md:grid-cols-2 gap-5">
              <textarea
                value={formData.domesticArbitration || ""}
                onChange={(e) => handleChange("domesticArbitration", e.target.value)}
                className="p-3 border rounded-lg"
                placeholder="Domestic Arbitration Experience"
              />

              <textarea
                value={formData.internationalArbitration || ""}
                onChange={(e) => handleChange("internationalArbitration", e.target.value)}
                className="p-3 border rounded-lg"
                placeholder="International Arbitration Experience"
              />
            </div>
          </Section>

          {/* EXPERTISE */}
          <Section icon={Clock} title="4. Areas of Expertise" active={showAllSections||sectionStep===3}>
            <div className="grid md:grid-cols-2 gap-5">

              <Input name="primaryExpertise"
                value={formData.primaryExpertise}
                onChange={(e) => handleChange("primaryExpertise", e.target.value)}
              />

              <Input name="secondaryExpertise"
                value={formData.secondaryExpertise}
                onChange={(e) => handleChange("secondaryExpertise", e.target.value)}
              />

              {/* INDUSTRY EXPERTISE */}
              <div className="md:col-span-2">
                <p className="text-sm font-medium text-[#0F1E3D] mb-3">
                  Industry Expertise
                </p>

                <div className="grid md:grid-cols-2 gap-3 text-sm">

                  {[
                    "Banking & Financial Services (BFSI)",
                    "Fintech & Digital Lending",
                    "Infrastructure & Construction",
                    "Real Estate & Property",
                    "Energy & Power",
                    "Oil & Gas",
                    "Telecommunications",
                    "Information Technology (IT) & Software",
                    "E-commerce & Digital Platforms",
                    "Consumer Disputes",
                    "MSME & Commercial Contracts",
                    "Insurance",
                    "Securities & Capital Markets",
                    "Insolvency & Bankruptcy",
                    "Employment & Labour",
                    "Intellectual Property (IPR)",
                    "International Trade & Cross-border Disputes",
                    "Logistics & Supply Chain",
                    "Healthcare & Pharmaceuticals",
                    "Education & EdTech",
                    "Government Contracts & Public Procurement",
                    "Maritime & Shipping",
                    "Aviation",
                    "Media & Entertainment",
                    "Environment & Sustainability",
                  ].map((industry) => (
                    <label key={industry} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        className="accent-[#0F1E3D]"
                        checked={(formData.industries || []).includes(industry)}
                        onChange={(e) => {
                          const existing = formData.industries || [];

                          if (e.target.checked) {
                            handleChange("industries", [...existing, industry]);
                          } else {
                            handleChange(
                              "industries",
                              existing.filter((i: string) => i !== industry)
                            );
                          }
                        }}
                      />
                      <span>{industry}</span>
                    </label>
                  ))}

                  {/* OTHER */}
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="accent-[#0F1E3D]"
                      checked={otherIndustry}
                      disabled={!!revision?.correction&&!revision.correction.scope.fields.includes("otherIndustry")} onChange={(e) => setOtherIndustry(e.target.checked)}
                    />
                    <span>Other (Specify)</span>
                  </label>
                </div>

                {otherIndustry && (
                  <input
                    type="text"
                    placeholder="Please specify other industry"
                    className="mt-4 w-full p-3 border border-gray-200 rounded-lg"
                    value={formData.otherIndustry || ""}
                    onChange={(e) => handleChange("otherIndustry", e.target.value)}
                  />
                )}
              </div>

              {/* PANEL SELECTION */}
              <Select
                name="panel"
                value={formData.panel}
                onChange={(e) => handleChange("panel", e.target.value)}
              >
                <option value="">Select Panel Applied For</option>
                <option>Arbitrator above 15 years professional experience</option>
                <option>Arbitrator less than 15 years</option>
                <option>Mediator</option>
              </Select>

            </div>
          </Section>

          {/* DOCUMENTS */}
          <Section icon={CreditCard} title="5. Upload Documents" active={showAllSections||sectionStep===4}>
            <div className="grid md:grid-cols-2 gap-5">
              {[
                { key: "photograph", label: "Photograph" },
                { key: "cv", label: "CV" },
                { key: "certificates", label: "Qualification Certificates" },
                { key: "writingSample", label: "Writing Sample / Award" },
                { key: "reference1", label: "Reference 1" },
                { key: "reference2", label: "Reference 2" },
              ].map((doc) => (
                <div
                  key={doc.key}
                  className="border border-dashed p-6 text-center rounded-xl bg-[#fffafa]"
                >
                  <p className="font-medium">{doc.label}</p>{revision?.documents.includes(doc.key)&&<p className="text-green-700 text-sm">{revision.correction?.scope.documents.includes(doc.key)?"Previously received — upload requested replacement; original retained":"Previously received — retained"}</p>}

                  <input
                    type="file"
                    aria-label={doc.label}
                    disabled={revision?.correction?!revision.correction.scope.documents.includes(doc.key):revision?.documents.includes(doc.key)}
                    accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                    className="mt-3 block w-full text-sm"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file && file.size > 0 && file.size <= 10*1024*1024 && /\.(pdf|jpe?g|png)$/i.test(file.name)) {
                        handleChange(doc.key, file);
                      } else { handleChange(doc.key, undefined); e.target.value=""; if(file)window.alert("Select a PDF, JPEG or PNG file no larger than 10 MB."); }
                    }}
                  />

                  {isSelectedDocument(formData[doc.key]) && (
                    <p className="text-xs text-green-600 mt-2">
                      Attached: {formData[doc.key].name} ({Math.ceil(formData[doc.key].size/1024)} KB)
                    </p>
                  )}

                  <p className="text-xs text-gray-400 mt-1">
                    PDF / JPEG / PNG · Maximum 10 MB each
                  </p>
                </div>
              ))}
            </div>
          </Section>

          {/* DECLARATION */}
          <Section icon={ShieldCheck} title="6. Declaration & Consent" active={showAllSections||sectionStep===5}>
            <h4 className="font-semibold mb-3">Applicant's Acceptance and Confirmation</h4>
            <p className="mb-4 text-sm text-gray-600">{submissionOpen?"Review the approved privacy notice before submitting.":"Illustrative application form — no information is being submitted. Please use fictional information only."} {policies ? <a href={policies.privacy.url} target="_blank" rel="noopener noreferrer" className="underline">View approved Privacy Notice ({policies.privacy.version})</a> : <a href="/privacy-notice" className="underline">View draft Privacy Notice — approval pending</a>}.</p>
            <div className="space-y-4 text-sm text-gray-600">

              <label className="flex gap-3">
                <input
                  type="checkbox"
                  checked={formData.declarationTruth === true}
                  onChange={(e) => handleChange("declarationTruth", e.target.checked)}
                />
                I declare that all information is true and correct.
              </label>

              <label className="flex gap-3">
                <input
                  type="checkbox"
                  checked={formData.declarationDiscretion === true}
                  onChange={(e) => handleChange("declarationDiscretion", e.target.checked)}
                />
                I understand empanelment is subject to institutional discretion.
              </label>

              <label className="flex gap-3">
                <input
                  type="checkbox"
                  checked={formData.declarationConsent === true}
                  onChange={(e) => handleChange("declarationConsent", e.target.checked)}
                />
                I acknowledge that I have read and understood the Privacy Notice and expressly consent to the collection, verification, retention and processing of my personal information and documents for the specified empanelment and institutional administration purposes.
              </label>

            </div>

            <label className="flex gap-3 mt-4 text-sm"><input type="checkbox" checked={!!formData.rulesAccepted} onChange={(e) => handleChange("rulesAccepted", e.target.checked)} /><span>I confirm that I have read, understood and accepted the <a href={policies?.rules.url ?? "/empanelment-rules-2026.pdf"} target="_blank" rel="noopener noreferrer" className="underline">Samanjasya ODR Empanelment Rules, 2026</a>, and agree to be bound by the provisions thereof.</span></label>
            <div className="grid md:grid-cols-2 gap-5 mt-6">
              <Input
                name="declarationName"
                placeholder={submissionOpen?"Full name":"Enter a fictional full name"}
                value={formData.declarationName}
                onChange={(e) => handleChange("declarationName", e.target.value)}
              />
              <p className="text-xs text-gray-500 mt-1">
                {submissionOpen?"Enter your name to confirm your declarations.":"For demonstration only; no signature or acceptance is recorded."}
              </p>

              <label className="block text-sm font-medium">Declaration date (required) — select explicitly
              <DateField
                name="declarationDate"
                label="Select Declaration Date"
                value={formData.declarationDate}
                onChange={(e) => handleChange("declarationDate", e.target.value)}
              />{!formData.declarationDate&&<span className="text-amber-800">No date recorded yet.</span>}</label>
            </div>
          </Section>

          {!showAllSections&&<div className="sam-guide-actions">
            <button type="button" className="sam-button" disabled={sectionStep===0} onClick={()=>goToSection(sectionStep-1)}>← Previous section</button>
            {sectionStep<5?<button type="button" className="sam-button sam-button-primary" onClick={()=>goToSection(sectionStep+1)}>Continue →</button>:<span className="sam-muted">Review the required declarations and submission details below.</span>}
          </div>}
          </div>
          <DigitalConcierge/>
          </div>
          {/* FEE BLOCK */}
          <div className="bg-white border rounded-2xl p-6 flex justify-between items-center shadow-sm">
            <div>
              <h3 className="font-bold text-[#0F1E3D]">
                Application Fee
              </h3>
              <p className="text-sm text-gray-500">
                No application or assessment fee until further notice
              </p>
            </div>
            <div className="text-2xl font-bold text-[#0F1E3D]">
              ₹0
            </div>
          </div>

          {draftService && !revision && <div className="mt-6 bg-white border rounded-xl p-5">
            <label className="flex gap-3 mb-4 text-sm"><input type="checkbox" checked={draftPrivacyAcknowledged} disabled={!policies} onChange={e=>setDraftPrivacyAcknowledged(e.target.checked)}/><span>I acknowledge the <a href={policies?.privacy.url ?? "/privacy-notice"} target="_blank" rel="noopener noreferrer" className="underline">Privacy Notice</a> and request encrypted storage of my draft details for later completion. Documents are not saved with drafts.</span></label>
            <button disabled={draftBusy||!policies||!draftPrivacyAcknowledged} onClick={persistDraft} className="px-5 py-3 bg-[#0F1E3D] text-white rounded-xl disabled:opacity-50">Save Draft for Later</button>
            {draftToken && <div className="mt-4"><p className="font-semibold">Private draft access code</p><input readOnly value={draftToken} className="w-full border rounded p-2 mt-2" aria-label="Private draft access code"/><p className="text-sm mt-2">Keep this code private. Anyone holding it can access this draft. It cannot be recovered if lost. Unsaved submissions are not created by this action. Saved draft access expires after 30 days without an update.</p><button disabled={draftBusy} onClick={removeDraft} className="mt-3 underline text-sm">Delete saved draft permanently</button></div>}
          </div>}
          {draftMessage && <p role="status" className="mt-3 text-sm">{draftMessage}</p>}
          {/* BUTTONS */}
          <p className="mt-4 font-medium">Documents attached: {selectedDocuments.length} of 6. CV required.</p><div className="mt-10 flex flex-wrap gap-4">
            <button disabled={!!revision} onClick={() => { setHasDraft(true); setScreen("landing"); }} className="px-6 py-3 border border-[#0F1E3D] text-[#0F1E3D] rounded-xl">Save Draft (This Session)</button>
            <button type="button" onClick={() => {setScreen("preview");window.scrollTo(0,0);}} className="cursor-pointer px-6 py-3 border border-[#0F1E3D] rounded-xl">Preview Application</button>
            <button type="button" disabled={submitBusy||uncertain} onClick={()=>{if(!accepted||!submissionOpen||!policies||window.confirm("Submit your application with "+selectedDocuments.length+" attached document(s)?"))void handleApplicationSubmit();}} className="cursor-pointer px-6 py-3 bg-[#0F1E3D] text-white rounded-xl disabled:opacity-50">{submitBusy?"Submitting…":"Submit Application"}</button>
          </div>
          {missingSubmissionFields.length>0&&<p className="mt-3 text-sm text-amber-800" role="status">Required before submission: {missingSubmissionFields.join("; ")}.</p>}
          {!submissionOpen&&<p className="text-sm text-amber-800">Live submissions are currently unavailable.</p>}
          {submitMessage&&<p role="alert" className="mt-3 text-red-700">{submitMessage}</p>}
          <p className="mt-3 text-sm text-gray-500">Session-only drafts are lost when this page is closed or refreshed. If available, use Save Draft for Later to store form details securely.</p>

        </section>
        )}
      {screen === "preview" && (
        <section className="sam-pane sam-inset max-w-4xl mx-auto p-6 my-8 bg-white border rounded-2xl">
          <h2 className="text-3xl font-bold">Preview Application</h2><p className="mt-3 font-medium">{selectedDocuments.length} of 6 document categories attached. CV required.</p>
          <p className="mt-3 text-sm text-gray-600">Draft — not submitted. Review your entered details and selected document names. {!submissionOpen&&"This is a demonstration only."}</p>
          <dl className="mt-6 divide-y">
            {Object.entries(formData).filter(([key]) => otherIndustry || key !== "otherIndustry").map(([key, value]) => (
              <div key={key} className="grid sm:grid-cols-2 gap-2 py-3">
                <dt className="font-medium capitalize">{key.replace(/([A-Z0-9])/g, " $1")}</dt>
                <dd className="break-words whitespace-pre-wrap">{isSelectedDocument(value) ? value.name : Array.isArray(value) ? value.join(", ") || "Not provided" : typeof value === "boolean" ? (value ? "Yes" : "No") : String(value ?? "") || "Not provided"}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-6 flex flex-wrap gap-4">
            <button disabled={submitBusy||uncertain} type="button" onClick={() => {setScreen("apply");window.scrollTo(0,0);}} className="cursor-pointer px-6 py-3 border rounded-xl">Edit Application</button>
            <button disabled={submitBusy||uncertain} onClick={() => { if (!accepted||!submissionOpen||!policies||window.confirm("Submit your application with "+selectedDocuments.length+" attached document(s)?")) void handleApplicationSubmit(); }} className="px-6 py-3 bg-[#0F1E3D] text-white rounded-xl disabled:opacity-50">{submitBusy?"Submitting…":submissionOpen?"Submit Application":"Submissions unavailable"}</button>
          </div>
        </section>
      )}
      {screen==="preview"&&submitMessage&&<p role="alert" className="max-w-4xl mx-auto p-4">{submitMessage}</p>}{screen==="preview"&&uncertain&&revision&&revisionRequest&&<div className="max-w-4xl mx-auto p-4"><button type="button" className="bg-[#0F1E3D] text-white rounded p-3" onClick={async()=>{try{const r=await fetch("/api/applicant/revision",{method:"POST",headers:{"x-application-reference":revision.reference,"x-application-code":revision.code,"x-revision-action":"check","x-request-id":revisionRequest}});const j=await r.json();if(!r.ok||!j.ok)throw Error();if(j.committed){setReceipt({reference:revision.reference,acceptedAt:"",trackingCode:revision.code,documentCount:j.documentCount});setRevision(null);setUncertain(false);setScreen("confirmation");}else setSubmitMessage("No committed revision found yet. Contact the institution before retrying; an earlier request may still be processing.");}catch{setSubmitMessage("Unable to verify submission. Contact the institution.");}}}>Check submission outcome</button></div>}
      {(screen==="resume"||screen==="status") && <section className="sam-pane sam-inset max-w-xl mx-auto my-10 bg-white border rounded-2xl p-6">
        <h2 className="text-2xl font-bold">{screen==="resume"?"Resume Existing Application":"View Application Status"}</h2>
        <p className="mt-3 text-sm">Enter your private application access code. Do not share it with anyone.</p>{screen==="status"&&<p className="mt-3 text-sm">Forgot your access code? <a className="underline" href={"mailto:empanelment@samanjasya.com?subject="+encodeURIComponent("Request for application access code")+"&body="+encodeURIComponent("Dear Samanjasya ODR,\nPlease assist with recovery of my application access code.\nApplication reference: "+trackingReference+"\nRegistered name:\nRegistered email:\nRegistered mobile:\n")}>Request Access Code</a>. Identity verification is required before institutional recovery.</p>}
        <input type="password" autoComplete="off" value={accessCode} onChange={e=>{setAccessCode(e.target.value);setStatusResult("");setStatusDetails(null);}} placeholder="Application access code" aria-label="Private access code" className="w-full mt-4 p-3 border rounded-xl"/>
        {screen==="status"&&emailTracking&&<label className="block mt-3"><input type="checkbox" checked={emailMode} onChange={e=>{setEmailMode(e.target.checked);setEmailConsent(false);setStatusResult("");setStatusDetails(null);}}/> Use registered email instead of application reference (synthetic fixture)</label>}
        {screen==="status"&&emailTracking&&emailMode&&<div className="border rounded p-3 mt-3 space-y-3"><label className="block">Registered email<input type="email" autoComplete="email" className="block w-full border rounded p-2" value={trackingEmail} onChange={e=>{setTrackingEmail(e.target.value);setEmailConsent(false);setStatusDetails(null);setStatusResult("");}}/></label><p className="text-sm">Use exactly the email address entered when submitting your application. We use it to verify access or record your recovery request. This is a synthetic test; do not enter real personal information.</p><label className="flex gap-2 text-sm"><input type="checkbox" checked={emailConsent} disabled={!policies} onChange={e=>setEmailConsent(e.target.checked)}/><span>I have read the <a className="underline" href={policies?.privacy.url??"/privacy-notice"} target="_blank" rel="noopener noreferrer">Privacy Notice</a> and consent to this use of my email.</span></label><button type="button" disabled={draftBusy||!emailConsent||!trackingEmail.trim()||!policies} className="border rounded p-2" onClick={requestEmailRecovery}>Request access code assistance</button></div>}
        {screen==="status"&&(!emailTracking||!emailMode)&&<input value={trackingReference} onChange={e=>{setTrackingReference(e.target.value);setStatusResult("");setStatusDetails(null);}} placeholder="Application reference" className="w-full mt-3 p-3 border rounded" aria-label="Application reference"/>}
        <div className="flex gap-3 mt-4"><button disabled={draftBusy||!accessCode.trim()||(screen==="status"&&(emailTracking&&emailMode?(!trackingEmail.trim()||!emailConsent||!policies):!trackingReference.trim()))} onClick={screen==="status"?trackApplication:resumeDraft} className="bg-[#0F1E3D] text-white rounded-xl px-5 py-3 disabled:opacity-50">Continue</button><button onClick={()=>{setAccessCode("");setStatusDetails(null);setStatusResult("");setScreen("landing");}} className="border rounded-xl px-5 py-3">Back</button></div>
        {screen==="status"&&<ApplicantRecovery key={trackingReference+":"+(statusResult?"authenticated":"anonymous")} reference={trackingReference} accessCode={accessCode} authenticated={!!statusResult&&!!statusDetails} onRecovered={code=>{setAccessCode(code);setStatusResult("");setStatusDetails(null);setDraftMessage("Replacement code entered. Select Continue to view status.");}}/>}{draftMessage&&<p role="status" className="mt-4">{draftMessage}</p>}
        {statusResult&&<p role="status" className="mt-4 font-semibold">{statusResult}</p>}{screen==="status"&&statusDetails&&<div className="mt-6 space-y-4">{statusDetails.examination&&<section className="border rounded-xl p-4 space-y-3"><h3 className="font-bold">Official Empanelment Assessment</h3><p>Attempt {statusDetails.examination.attemptNumber} · {statusDetails.examination.state==="authorized"?"Authorized":statusDetails.examination.state==="started"?"In progress":statusDetails.examination.state==="submitted"?"Submitted":statusDetails.examination.state==="expired"?"Time expired":"Authorization withdrawn"}</p>{["authorized","started"].includes(statusDetails.examination.state)&&<><p className="text-sm">Use your application reference and private access code on the examination page.</p><a className="inline-block bg-[#0F1E3D] text-white rounded-lg px-4 py-3" href="/official-assessment">{statusDetails.examination.state==="started"?"Resume official examination":"Proceed to official examination"}</a></>}</section>}{statusDetails.correction&&<section className="border rounded-xl p-4 space-y-3"><h3 className="font-bold">Correction journey</h3>{statusDetails.correction.active&&<div className="bg-[#faf7ef] rounded p-3"><strong>{statusDetails.correction.active.state==="open"?"Action required":"Awaiting scrutiny"}</strong><p className="whitespace-pre-wrap">{statusDetails.correction.active.message}</p><p>Requested fields: {statusDetails.correction.active.scope.fields.join(", ")||"None"}</p><p>Requested documents: {statusDetails.correction.active.scope.documents.join(", ")||"None"}</p></div>}{statusDetails.correction.events.map((e,i)=><article key={i} className="border rounded p-3"><p className="capitalize font-semibold">{e.event}</p><p className="whitespace-pre-wrap">{e.message}</p><p className="text-xs">{new Date(e.recordedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</p></article>)}</section>}<h3 className="font-bold">Institutional observations</h3>{statusDetails.observations?.length?statusDetails.observations.map((o,i)=><article key={i} className="border rounded p-3"><p className="whitespace-pre-wrap">{o.message}</p><p className="text-xs text-gray-600">{new Date(o.recorded_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</p></article>):<p>No observations published.</p>}<h3 className="font-bold">Documents received</h3><p>{statusDetails.documents?.join(", ")||"No documents recorded"}</p>{statusDetails.canUpload&&<button type="button" className="bg-[#0F1E3D] text-white rounded p-3" disabled={draftBusy} onClick={async()=>{setDraftBusy(true);try{const r=await fetch("/api/applicant/revision",{method:"POST",headers:{"x-application-reference":trackingReference.trim(),"x-application-code":accessCode.trim(),"x-revision-action":"load"}});const j=await r.json();if(!r.ok||!j.ok)throw Error();setRevision({reference:trackingReference.trim().toUpperCase(),code:accessCode.trim(),documents:j.documents,correction:j.correction});setFormData({...j.data,declarationTruth:false,declarationDiscretion:false,rulesAccepted:false,declarationConsent:false,declarationDate:""});setOtherIndustry(Boolean(j.data.otherIndustry));setHasDraft(false);setDraftToken("");setSubmitMessage("");setUncertain(false);setScreen("apply");window.scrollTo(0,0);}catch{setDraftMessage("Correction unavailable. Contact empanelment@samanjasya.com.");}finally{setDraftBusy(false);}}}>Edit & Resubmit Application</button>}{statusDetails.certificateAvailable&&<button type="button" className="cursor-pointer bg-[#0F1E3D] text-white rounded p-3" onClick={async()=>{try{const r=await fetch("/api/applicant/certificate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({reference:trackingReference.trim(),code:accessCode.trim()})});if(!r.ok)throw Error();const url=URL.createObjectURL(await r.blob());const a=document.createElement("a");a.href=url;a.download="empanelment-certificate.pdf";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{setDraftMessage("Certificate unavailable. Refresh status and try again.");}}}>Download Empanelment Certificate</button>}</div>}
      </section>}
    </div>
  );
}