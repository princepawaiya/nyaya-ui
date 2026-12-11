"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
type Props={reference:string;rulesVersion:string;latestEligibility?:string;latestAssessment?:string;hasAssessment:boolean;hasTraining:boolean;assessmentOnly?:boolean};
export default function ReviewForms({reference,rulesVersion,latestEligibility,latestAssessment,hasAssessment,hasTraining,assessmentOnly=false}:Props){
 const router=useRouter();
 const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const submit=async(review:Record<string,unknown>)=>{if(busy)return;setBusy(true);setMessage("");try{const r=await fetch("/api/admin/reviews",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({reference,review})});const result=await r.json();if(!r.ok)throw Error(result.message??"Review could not be saved.");setMessage("Review record saved.");router.refresh();}catch(e){setMessage(e instanceof Error?e.message:"Unable to save review.");}finally{setBusy(false);}};
 const eligibilityLocked=hasAssessment||hasTraining,assessmentLocked=hasTraining;
 return <section className="bg-white border rounded-xl p-6 my-5 space-y-8"><div><h2 className="font-bold">Administrative review workflow</h2><p className="text-sm mt-1">Append-only records. Later stages lock earlier determinations. No entry here constitutes empanelment approval or certificate issuance.</p></div>
 {!assessmentOnly&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);submit({kind:"eligibility",outcome:f.get("outcome"),reasons:f.get("reasons"),rulesVersion});}}>
  <h3 className="font-semibold">1. Eligibility review</h3><p className="text-sm">Latest: {latestEligibility??"not recorded"}{eligibilityLocked?" · locked after later-stage record":""}</p>
  <select name="outcome" disabled={busy||eligibilityLocked} className="border rounded p-3 w-full"><option value="pending">Pending</option><option value="clarification_required">Clarification required</option><option value="eligible">Eligible</option><option value="ineligible">Ineligible</option></select>
  <textarea name="reasons" required maxLength={4000} rows={4} disabled={busy||eligibilityLocked} className="border rounded p-3 w-full" placeholder="Reasoned eligibility record under the approved rules"/>
  <button disabled={busy||eligibilityLocked} className="bg-[#102b40] text-white rounded px-5 py-3 disabled:opacity-40">Record eligibility</button>
 </form>}
 <form className="space-y-3 border-t pt-6" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const rawScore=String(f.get("score")??"").trim(),rawMax=String(f.get("maximumScore")??"").trim();submit({kind:"assessment",outcome:f.get("outcome"),reasons:f.get("reasons"),rulesVersion,authorityReference:f.get("authorityReference"),score:rawScore?Number(rawScore):null,maximumScore:rawMax?Number(rawMax):null});}}>
  <h3 className="font-semibold">2. Assessment / exemption</h3><p className="text-sm">Available only after eligibility is recorded as eligible. Latest: {latestAssessment??"not recorded"}{assessmentLocked?" · locked after training record":""}</p>
  <select name="outcome" disabled={busy||latestEligibility!=="eligible"||assessmentLocked} className="border rounded p-3 w-full"><option value="pending">Pending</option><option value="passed">Passed</option><option value="failed">Failed</option><option value="exempted">Exempted under approved authority</option></select>
  <div className="grid md:grid-cols-2 gap-3"><input name="score" type="number" min="0" step="0.01" placeholder="Score (for passed/failed)" disabled={busy||latestEligibility!=="eligible"||assessmentLocked} className="border rounded p-3"/><input name="maximumScore" type="number" min="0.01" step="0.01" placeholder="Maximum score" disabled={busy||latestEligibility!=="eligible"||assessmentLocked} className="border rounded p-3"/></div>
  <input name="authorityReference" required maxLength={255} placeholder="Assessment / exemption authority reference" disabled={busy||latestEligibility!=="eligible"||assessmentLocked} className="border rounded p-3 w-full"/>
  <textarea name="reasons" required maxLength={4000} rows={4} placeholder="Assessment reasons or exemption basis" disabled={busy||latestEligibility!=="eligible"||assessmentLocked} className="border rounded p-3 w-full"/>
  <button disabled={busy||latestEligibility!=="eligible"||assessmentLocked} className="bg-[#102b40] text-white rounded px-5 py-3 disabled:opacity-40">Record assessment</button>
 </form>
 <form className="space-y-3 border-t pt-6" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);submit({kind:"training",outcome:f.get("outcome"),notes:f.get("notes"),trainingReference:f.get("trainingReference"),completedOn:String(f.get("completedOn")??"").trim()||null});}}>
  <h3 className="font-semibold">3. Mandatory ODR training</h3><p className="text-sm">Available after a passed or formally exempted assessment. A completed training record is evidence only; institutional empanelment remains separate.</p>
  <select name="outcome" disabled={busy||!["passed","exempted"].includes(latestAssessment??"")} className="border rounded p-3 w-full"><option value="pending">Pending</option><option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="not_completed">Not completed</option></select>
  <input name="trainingReference" required maxLength={255} placeholder="Training batch / certificate / institutional reference" disabled={busy||!["passed","exempted"].includes(latestAssessment??"")} className="border rounded p-3 w-full"/>
  <input name="completedOn" type="date" max={new Date().toISOString().slice(0,10)} disabled={busy||!["passed","exempted"].includes(latestAssessment??"")} className="border rounded p-3 w-full"/>
  <textarea name="notes" required maxLength={4000} rows={4} placeholder="Training record and observations" disabled={busy||!["passed","exempted"].includes(latestAssessment??"")} className="border rounded p-3 w-full"/>
  <button disabled={busy||!["passed","exempted"].includes(latestAssessment??"")} className="bg-[#102b40] text-white rounded px-5 py-3 disabled:opacity-40">Record training</button>
 </form><p role="status" className="text-sm">{message}</p></section>;
}
