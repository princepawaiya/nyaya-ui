"use client";
import {useEffect,useState} from "react";
import {choices,type InvitationProfile,type ProfileField} from "@/lib/invitation-fields";
import type {ExemptionEvidence} from "@/lib/invitation-profile";
type Draft={id:string;revision:number;updatedAt:string};
type Entry={actorName:string;actorRole:string;event:string;recordedAt:string;detail?:{evidence?:ExemptionEvidence}};
type Field={key:ProfileField;label:string;type?:string;required?:boolean;long?:boolean};
const groups:{title:string;fields:Field[]}[]=[
 {title:"Personal and contact details",fields:[
  {key:"title",label:"Title / prefix"},{key:"firstName",label:"First name",required:true},{key:"middleName",label:"Middle name"},{key:"lastName",label:"Last name",required:true},{key:"displayName",label:"Full professional name"},
  {key:"email",label:"Email address",type:"email",required:true},{key:"phone",label:"Mobile number",type:"tel",required:true},{key:"alternatePhone",label:"Alternate phone",type:"tel"},{key:"dob",label:"Date of birth",type:"date"},{key:"nationality",label:"Nationality"},
  {key:"address",label:"Residential address",long:true},{key:"postalAddress",label:"Postal / correspondence address",long:true},{key:"city",label:"City"},{key:"state",label:"State"},{key:"pinCode",label:"PIN / postal code"},{key:"country",label:"Country"},{key:"contactPreference",label:"Preferred contact method"},
  {key:"pan",label:"PAN (if required)"},
 ]},
 {title:"Professional qualifications",fields:[{key:"category",label:"Professional category"},{key:"qualification",label:"Highest qualification"},{key:"otherQualification",label:"Other qualifications"},{key:"barStatus",label:"Bar Council enrolment status"},{key:"barCouncil",label:"State Bar Council"},{key:"barRegistration",label:"Bar Council registration number"},{key:"barEnrollmentDate",label:"Bar enrolment date",type:"date"},{key:"organisation",label:"Organisation"},{key:"designation",label:"Current / last designation"}]},
 {title:"Experience and specialization",fields:[{key:"experienceYears",label:"Years of experience",type:"number"},{key:"specialization",label:"Primary specialization"},{key:"experienceSummary",label:"Experience, qualifications and arbitration appointments",long:true},{key:"languages",label:"Working languages"},{key:"panel",label:"Proposed panel"}]},
 {title:"Recommendation",fields:[{key:"recommendedBy",label:"Recommended by"},{key:"recommenderCapacity",label:"Designation / institutional capacity"},{key:"recommendationDate",label:"Recommendation date",type:"date"},{key:"recommendationReasons",label:"Recommendation reasons",long:true}]}
];
const initialEvidence:ExemptionEvidence={scope:"assessment",outcome:"recommended",ruleReference:"",authorityReference:"",reasons:""};
const date=(x:string)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(x));
const control="block w-full mt-1 p-3 border rounded-lg bg-white text-[#102b40]";
export default function InvitationWorkspace({canRecordExemption}:{canRecordExemption:boolean}){
 const [drafts,setDrafts]=useState<Draft[]>([]),[current,setCurrent]=useState<Draft|null>(null),[profile,setProfile]=useState<InvitationProfile>({}),[history,setHistory]=useState<Entry[]>([]),[evidence,setEvidence]=useState(initialEvidence),[index,setIndex]=useState(0),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[editing,setEditing]=useState(false);
 async function api(id?:string){const r=await fetch("/api/admin/invitations"+(id?"?id="+encodeURIComponent(id):""),{cache:"no-store"});const j=await r.json();if(!r.ok||!j.ok)throw Error("Invitation workspace unavailable");return j.result;}
 async function refresh(){setDrafts(await api());}
 useEffect(()=>{refresh().catch(()=>setMessage("Invitation workspace unavailable. Check the staging configuration and migration."));},[]);
 async function load(id:string){setBusy(true);setMessage("");try{const d=await api(id);setCurrent(d);setProfile(d.profile);setHistory(d.history);setEvidence(initialEvidence);setEditing(true);setIndex(0);}catch{setMessage("Unable to open the draft.");}finally{setBusy(false);}}
 function start(){setCurrent(null);setProfile({});setHistory([]);setEvidence(initialEvidence);setEditing(true);setIndex(0);setMessage("");}
 async function save(action:"save"|"exemption"){
  if(busy)return;setBusy(true);setMessage("");
  try{
   const body=action==="save"?{action,id:current?.id,revision:current?.revision,profile}:{action,id:current?.id,revision:current?.revision,evidence};
   const r=await fetch("/api/admin/invitations",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
   const j=await r.json();if(!r.ok||!j.ok){setMessage(j.message??"Unable to save the record.");return;}
   const d=await api(j.result.id);setCurrent(d);setProfile(d.profile);setHistory(d.history);setEvidence(initialEvidence);await refresh();
   setMessage(action==="save"?"Invitation draft saved. No appointment or invitation email has been issued.":"Assessment exemption evidence recorded. No assessment or appointment outcome has been changed.");
  }catch{setMessage("Unable to confirm the action. Reload the draft before trying again.");}finally{setBusy(false);}
 }
 function field(f:Field){
  const value=profile[f.key]??"",onChange=(v:string)=>setProfile(previous=>({...previous,[f.key]:v}));
  const opts=(choices as Partial<Record<ProfileField,readonly string[]>>)[f.key];
  return <label key={f.key} className={"block text-sm font-semibold "+(f.long?"sm:col-span-2":"")}>{f.label}{f.required?" *":""}{opts?<select className={control} value={value} onChange={e=>onChange(e.target.value)}><option value="">Select</option>{opts.map(x=><option key={x}>{x}</option>)}</select>:f.long?<textarea className={control} rows={3} maxLength={2000} value={value} onChange={e=>onChange(e.target.value)}/>:<input className={control} autoComplete="off" type={f.type??"text"} value={value} maxLength={255} min={f.type==="number"?0:undefined} max={f.type==="number"?90:undefined} onChange={e=>onChange(e.target.value)}/>}</label>;
 }
 const update=(k:keyof ExemptionEvidence,v:string)=>setEvidence(old=>({...old,[k]:v}) as ExemptionEvidence);
 return <main className="v4-admin-workspace w-full min-w-0 max-w-6xl mx-auto p-4 md:p-8 space-y-5"><header className="rounded-xl bg-[#102b40] text-white p-6"><p className="text-sm text-[#e4cc98]">Institutional Administration</p><h1 className="text-2xl font-bold">Invitation-based empanelment</h1><p className="mt-2 text-sm">Staging intake workspace. Draft only; no appointment or email is issued.</p></header>
 <section className="bg-white border rounded-xl p-4 md:p-6"><div className="flex flex-wrap gap-3 items-center justify-between"><h2 className="font-bold text-lg">Invitation drafts</h2><button type="button" disabled={busy} onClick={start} className="bg-[#102b40] text-white px-4 py-3 rounded-lg">Invite to be an Arbitrator</button></div>
 <p className="text-sm mt-2">Drafts remain separate from submitted applications until the Registrar completes the controlled handover.</p>
 <ul className="mt-4 space-y-2">{drafts.map(d=><li key={d.id}><button disabled={busy} className="border rounded p-3 w-full text-left break-all" onClick={()=>void load(d.id)}><strong>{d.id}</strong><span className="block text-sm">Revision {d.revision} · {date(d.updatedAt)}</span></button></li>)}</ul>{!drafts.length&&<p className="text-sm mt-3">No invitation drafts.</p>}</section>
 {editing&&<section className="bg-white border rounded-xl p-4 md:p-6 space-y-4">
 <h2 className="text-lg font-bold">{current?"Edit invitation draft":"New invitation draft"}</h2>
 <p className="text-sm">Do not enter real personal information into a staging environment. PAN and other profile information are encrypted at rest.</p>
 <nav aria-label="Invitation form sections" className="flex flex-wrap gap-2">{groups.map((g,i)=><button type="button" key={g.title} disabled={busy} aria-current={i===index?"step":undefined} onClick={()=>setIndex(i)} className={"px-3 py-2 border rounded "+(i===index?"bg-[#102b40] text-white":"bg-white")}>{i+1}. {g.title}</button>)}</nav>
 <h3 className="font-bold">{groups[index].title}</h3><div className="grid sm:grid-cols-2 gap-4">{groups[index].fields.map(field)}</div>
 <div className="flex flex-wrap gap-2"><button type="button" disabled={busy||index===0} onClick={()=>setIndex(i=>i-1)} className="border rounded px-4 py-3">Previous</button><button type="button" disabled={busy||index===groups.length-1} onClick={()=>setIndex(i=>i+1)} className="border rounded px-4 py-3">Next</button><button disabled={busy} type="button" onClick={()=>void save("save")} className="bg-[#102b40] text-white rounded px-4 py-3">Save invitation draft</button></div>
 {current&&<a href={"/admin/invitation-documents?draft="+encodeURIComponent(current.id)} className="inline-block border border-[#102b40] rounded px-4 py-3 font-semibold">Manage invitation documents</a>}
 {current&&<a href={"/admin/invitation-review?draft="+encodeURIComponent(current.id)} className="inline-block border border-[#102b40] rounded px-4 py-3 font-semibold">Institutional invitation review</a>}
 {current&&canRecordExemption&&<section className="border-t pt-4 space-y-3"><h3 className="font-bold">Formal assessment exemption evidence</h3><p className="text-sm">Evidence is retained with authenticated registrar identity and timestamp. This does not grant an exemption, waive training, or approve an appointment.</p>
 <label className="block text-sm font-semibold">Disposition<select className={control} value={evidence.outcome} onChange={e=>update("outcome",e.target.value)}><option value="recommended">Recommended</option><option value="authorized">Authorized under Rules</option><option value="refused">Refused</option></select></label>
 <label className="block text-sm font-semibold">Applicable Rules provision<input className={control} maxLength={255} value={evidence.ruleReference} onChange={e=>update("ruleReference",e.target.value)}/></label>
 <label className="block text-sm font-semibold">Authority / approval reference<input className={control} maxLength={255} value={evidence.authorityReference} onChange={e=>update("authorityReference",e.target.value)}/></label>
 <label className="block text-sm font-semibold">Reasons<textarea className={control} maxLength={2000} rows={3} value={evidence.reasons} onChange={e=>update("reasons",e.target.value)}/></label>
 <button type="button" disabled={busy} className="border border-[#102b40] rounded px-4 py-3" onClick={()=>void save("exemption")}>Record formal evidence</button></section>}
 <section className="border-t pt-4"><h3 className="font-bold">Draft history</h3><ul className="mt-2 space-y-2">{history.map((h,i)=><li key={i} className="border p-3 rounded text-sm"><strong>{h.event.replaceAll("_"," ")}</strong><p>{h.actorName} · {h.actorRole} · {date(h.recordedAt)}</p>{h.detail?.evidence&&<p className="mt-1">{h.detail.evidence.outcome} · Rule {h.detail.evidence.ruleReference} · Authority {h.detail.evidence.authorityReference} · {h.detail.evidence.reasons}</p>}</li>)}</ul></section>
 </section>}
 <p role="status" className="text-sm font-semibold">{message}</p></main>;
}
