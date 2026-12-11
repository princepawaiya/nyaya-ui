"use client";
import {useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";

export default function DecisionForm({reference,canDecide,canIssue,ready,finalOutcome,certificateState}:{reference:string;canDecide:boolean;canIssue:boolean;ready:boolean;finalOutcome:string;certificateState:string}){
 const router=useRouter();
 const [outcome,setOutcome]=useState("deferred"),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 async function send(url:string,input:Record<string,unknown>){
  if(busy)return;setBusy(true);setMessage("");
  try{const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({reference,input})});if(!r.ok)throw Error();setMessage("Recorded successfully.");router.refresh();}catch{setMessage("Unable to confirm action. Review authority, prerequisites and existing records before retrying.");}finally{setBusy(false);}
 }
 function decide(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);void send("/api/admin/institutional",{outcome,reasons:f.get("reasons"),conflictDeclaration:f.get("conflictDeclaration"),quorumReference:f.get("quorumReference"),noConflict:f.get("noConflict")==="on",panel:f.get("panel"),startsOn:f.get("startsOn"),endsOn:f.get("endsOn")});}
 const style="block w-full border rounded-lg p-3 mt-1";
 const button="bg-[#102b40] text-white px-5 py-3 rounded-lg disabled:opacity-40";
 return <section className="space-y-6">
 {canDecide&&(!finalOutcome||finalOutcome==="deferred")&&<form onSubmit={decide} className="bg-white border rounded-xl p-6 space-y-4"><h2 className="font-bold">Record institutional decision</h2><p className="text-sm">Record only a decision duly made under the approved authority and governance requirements. The reference to quorum evidence is not a substitute for verification of quorum.</p>
 <label>Outcome<select className={style} value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="deferred">Deferred</option><option value="rejected">Rejected</option><option value="approved" disabled={!ready}>Approved</option></select></label>
 {!ready&&<p className="text-sm">Approval requires eligible status, passed or authorised exempted assessment and completed training.</p>}
 <label>Reasoned decision<textarea className={style} name="reasons" required maxLength={4000} rows={4}/></label>
 <label>Conflict disclosure<textarea className={style} name="conflictDeclaration" required maxLength={1000}/></label>
 <label className="flex items-center gap-2"><input type="checkbox" name="noConflict" required/> I confirm no disqualifying conflict of interest.</label>
 <label>Quorum / competent authority minutes reference<input className={style} name="quorumReference" required maxLength={255}/></label>
 {outcome==="approved"&&<><label>Approved panel<select name="panel" required className={style}><option value="">Choose approved category</option><option>Arbitrator above 15 years professional experience</option><option>Arbitrator less than 15 years</option><option>Mediator</option></select></label><label>Tenure commencement<input name="startsOn" type="date" required className={style}/></label><label>Tenure expiry<input name="endsOn" type="date" required className={style}/></label></>}
 <button disabled={busy||outcome==="approved"&&!ready} className={button}>Record decision</button></form>}
 {canIssue&&finalOutcome==="approved"&&<section className="bg-white border rounded-xl p-6 space-y-4"><h2 className="font-bold">Certificate administration</h2><p className="text-sm">Issuance is a distinct authorised action, not an assessment result.</p>{certificateState==="none"&&<button className={button} disabled={busy} onClick={()=>{if(window.confirm("Issue the approved empanelment certificate?"))void send("/api/admin/institutional/certificate",{action:"issue"});}}>Issue certificate</button>}
 {certificateState==="active"&&<><a className="underline block" href={"/api/admin/institutional/certificate?reference="+encodeURIComponent(reference)}>Download certificate</a><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(window.confirm("Revoke this certificate?"))void send("/api/admin/institutional/certificate",{action:"revoke",reason:f.get("reason")});}}><label>Revocation reason<textarea name="reason" required maxLength={1000} className={style}/></label><button disabled={busy} className="mt-3 border border-red-700 text-red-700 rounded-lg p-3">Revoke certificate</button></form></>}
 {certificateState==="revoked"&&<p>Certificate revoked. Reissuance requires a separately approved workflow.</p>}</section>}
 <p role="status">{message}</p></section>;
}
