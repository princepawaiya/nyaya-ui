"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
export default function ScrutinyForm({reference}:{reference:string}){
 const [outcome,setOutcome]=useState("pending_verification"),[notes,setNotes]=useState(""),[applicantMessage,setApplicantMessage]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const router=useRouter();
 return <form className="bg-white border rounded-xl p-6 my-5 space-y-4" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setMessage("");try{const r=await fetch("/api/admin/scrutiny",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({reference,outcome,notes,applicantMessage})});if(!r.ok)throw Error();setNotes("");setApplicantMessage("");setMessage(applicantMessage.trim()?"Observation recorded and published to applicant.":"Internal observation recorded.");router.refresh();}catch{setMessage("Unable to confirm recording. Check the history before retrying.");}finally{setBusy(false);}}}>
 <h2 className="font-bold">Preliminary scrutiny</h2><p className="text-sm">This records administrative observations only, not eligibility or empanelment approval.</p>
 <label className="block">Outcome<select className="block border rounded p-3 w-full" value={outcome} onChange={e=>setOutcome(e.target.value)} disabled={busy}><option value="pending_verification">Pending verification</option><option value="clarification_required">Clarification required</option><option value="ready_for_eligibility_review">Ready for eligibility review</option></select></label>
 <label className="block">Internal observations (not visible to applicant)<textarea className="block border rounded p-3 w-full" required maxLength={2000} rows={5} value={notes} onChange={e=>setNotes(e.target.value)} disabled={busy}/></label>
 <label className="block">Observation for applicant (optional; published immediately)<textarea className="block border rounded p-3 w-full" maxLength={2000} rows={4} value={applicantMessage} onChange={e=>setApplicantMessage(e.target.value)} disabled={busy}/></label>
 <button className="bg-[#102b40] text-white rounded px-5 py-3 disabled:opacity-50" disabled={busy||!notes.trim()}>{busy?"Recording…":"Record observation"}</button><p role="status">{message}</p></form>;
}
