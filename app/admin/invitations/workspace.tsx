"use client";
import {useEffect,useState} from "react";
import {choices,institutionalCapacities,parseSpecializations,type InvitationProfile,type ProfileField} from "@/lib/invitation-fields";
import type {ExemptionEvidence} from "@/lib/invitation-profile";
type Draft={
 id:string;
 revision:number;
 updatedAt:string;
 applicantName?:string;
 displayReference?:string|null;
};
type Entry={actorName:string;actorRole:string;event:string;recordedAt:string;detail?:{evidence?:ExemptionEvidence}};
type Field={key:ProfileField;label:string;type?:string;required?:boolean;long?:boolean};
const groups:{title:string;fields:Field[]}[]=[
 {title:"Personal and contact details",fields:[
  {key:"title",label:"Title / prefix"},{key:"firstName",label:"First name",required:true},{key:"middleName",label:"Middle name"},{key:"lastName",label:"Last name",required:true},{key:"displayName",label:"Full professional name"},
  {key:"email",label:"Email address",type:"email",required:true},{key:"phone",label:"Mobile number",type:"tel",required:true},{key:"alternatePhone",label:"Alternate phone",type:"tel"},{key:"dob",label:"Date of birth",type:"date"},{key:"nationality",label:"Nationality"},
  {key:"postalAddress",label:"Postal / Communication Address",long:true},{key:"pinCode",label:"PIN / postal code"},{key:"state",label:"State"},{key:"city",label:"City"},{key:"country",label:"Country"},{key:"contactPreference",label:"Preferred contact method"},

 ]},
 {title:"Professional qualifications",fields:[{key:"category",label:"Professional category"},{key:"qualification",label:"Highest qualification"},{key:"otherQualification",label:"Other qualifications"},{key:"barStatus",label:"Bar Council enrolment status"},{key:"barCouncil",label:"State Bar Council"},{key:"barRegistration",label:"Bar Council registration number"},{key:"barEnrollmentDate",label:"Bar enrolment date",type:"date"},{key:"organisation",label:"Organisation"},{key:"designation",label:"Current / last designation"}]},
 {title:"Experience and specialization",fields:[{key:"experienceYears",label:"Years of experience",type:"number"},{key:"specialization",label:"Professional specialisations",long:true},{key:"experienceSummary",label:"Experience, qualifications and arbitration appointments",long:true},{key:"languages",label:"Working languages"},{key:"panel",label:"Proposed panel"}]},
 {title:"Recommendation",fields:[{key:"recommendedBy",label:"Recommended by"},{key:"recommenderCapacity",label:"Designation / institutional capacity"},{key:"recommendationDate",label:"Recommendation date",type:"date"},{key:"recommendationReasons",label:"Recommendation reasons",long:true}]}
];
const initialEvidence:ExemptionEvidence={scope:"assessment",outcome:"recommended",ruleReference:"",authorityReference:"",reasons:""};
const date=(x:string)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(x));
const control="block w-full mt-1 p-3 border rounded-lg bg-white text-[#102b40]";
function SpecializationControl({value,onChange}:{value:string;onChange:(v:string)=>void}){
 const [custom,setCustom]=useState("");
 const selected=parseSpecializations(value);
 const options=[...new Set([...choices.specialization.filter(x=>x!=="Other"),...selected])];

 function toggle(item:string){
  const next=selected.includes(item)?selected.filter(x=>x!==item):[...selected,item];
  if(next.length<=25&&next.join("; ").length<=2000)onChange(next.join("; "));
 }

 function add(){
  const item=custom.trim();
  if(!item||item.includes(";")||item.length>120)return;
  if(!selected.some(x=>x.toLowerCase()===item.toLowerCase())&&selected.length<25&&[...selected,item].join("; ").length<=2000)onChange([...selected,item].join("; "));
  setCustom("");
 }

 return <fieldset className="sm:col-span-2 border rounded-lg p-4 space-y-3">
 <legend className="font-semibold">Professional specialisations</legend>
 <p className="text-sm">Select all applicable specialisations.</p>
 <div className="grid sm:grid-cols-2 gap-3 max-h-72 overflow-y-auto">
 {options.map(item=><label key={item} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={selected.includes(item)} onChange={()=>toggle(item)}/><span>{item}</span></label>)}
 </div>
 <label className="block text-sm">Additional specialisation<input className={control} value={custom} maxLength={120} onChange={e=>setCustom(e.target.value)} placeholder="Enter another specialisation"/></label>
 <button type="button" className="border rounded px-3 py-2" disabled={!custom.trim()||custom.includes(";")||selected.length>=25} onClick={add}>Add specialisation</button>
 <p className="text-sm">{selected.length} selected (maximum 25)</p>
 </fieldset>;
}

function CapacityControl({value,onChange}:{value:string;onChange:(v:string)=>void}){
 const known=(institutionalCapacities as readonly string[]).includes(value);
 const [custom,setCustom]=useState(!!value&&!known);

 return <div className="space-y-2">
 <label className="block text-sm font-semibold">Designation / institutional capacity
 <select className={control} value={custom?"__custom__":value} onChange={e=>{
 if(e.target.value==="__custom__"){setCustom(true);onChange("");}
 else{setCustom(false);onChange(e.target.value);}
 }}>
 <option value="">Select designation</option>
 {institutionalCapacities.map(x=><option key={x}>{x}</option>)}
 <option value="__custom__">Other - specify designation</option>
 </select></label>
 {custom&&<label className="block text-sm">Specify designation<input className={control} maxLength={255} value={value} onChange={e=>onChange(e.target.value)}/></label>}
 <p className="text-xs">Descriptive designation only; does not grant system permissions.</p>
 </div>;
}

type PostalLocation={
 state:string;
 city:string;
 locality:string;
};

function PostalLookup({pin,country,state,city,onSelect}:{
 pin:string;
 country:string;
 state:string;
 city:string;
 onSelect:(state:string,city:string)=>void;
}){
 const [locations,setLocations]=useState<PostalLocation[]>([]);
 const [status,setStatus]=useState("");
 const [resultPin,setResultPin]=useState("");

 useEffect(()=>{
  setLocations([]);
  setStatus("");
  setResultPin("");

  if(country.trim()&&!/^india$/i.test(country.trim()))return;
  if(!/^[1-9][0-9]{5}$/.test(pin))return;

  const controller=new AbortController();

  const timer=setTimeout(async()=>{
   setStatus("Searching postal directory...");
   try{
    const r=await fetch(
     "/api/admin/postal-directory?pin="+encodeURIComponent(pin),
     {cache:"no-store",signal:controller.signal}
    );
    const j=await r.json();

    if(controller.signal.aborted)return;
    if(!r.ok||!j.ok)throw Error("Unavailable");

    const rows:PostalLocation[]=j.locations;
    setLocations(rows);
    setResultPin(pin);

    setStatus(rows.length
     ? "Postal locations found."
     : "PIN not found. Enter state and city manually.");

   }catch{
    if(!controller.signal.aborted)
     setStatus("Postal lookup unavailable. Enter location manually.");
   }
  },350);

  return ()=>{
   clearTimeout(timer);
   controller.abort();
  };
 },[pin,country]);

 useEffect(()=>{
  if(resultPin!==pin||!locations.length)return;
  if(country.trim()&&!/^india$/i.test(country.trim()))return;

  const pairs=new Map<string,PostalLocation>();
  for(const row of locations)
   pairs.set(JSON.stringify([row.state,row.city]),row);

  if(pairs.size===1&&!state&&!city){
   const row=[...pairs.values()][0];
   onSelect(row.state,row.city);
  }
 },[locations,resultPin,pin,country,state,city,onSelect]);

 return <div className="space-y-2">
 {status&&<p role="status" className="text-sm">{status}</p>}

 {resultPin===pin&&locations.length>0&&
 (!country.trim()||/^india$/i.test(country.trim()))&&
 <label className="block text-sm">
 Select postal location
 <select className={control} value="" onChange={e=>{
  if(e.target.value==="")return;
  const row=locations[Number(e.target.value)];
  if(row)onSelect(row.state,row.city);
 }}>
 <option value="">Choose location</option>
 {locations.map((row,i)=>
 <option key={i} value={i}>
 {[row.locality,row.city,row.state].filter(Boolean).join(", ")}
 </option>)}
 </select>
 </label>}
 <p className="text-xs">
 State and city may also be entered manually.
 </p>
 </div>;
}

export default function InvitationWorkspace({canRecordExemption}:{canRecordExemption:boolean}){
 const [drafts,setDrafts]=useState<Draft[]>([]),[current,setCurrent]=useState<Draft|null>(null),[profile,setProfile]=useState<InvitationProfile>({}),[history,setHistory]=useState<Entry[]>([]),[evidence,setEvidence]=useState(initialEvidence),[index,setIndex]=useState(0),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[editing,setEditing]=useState(false);
 const [search,setSearch]=useState("");
 const filteredDrafts=drafts.filter(d=>
  [d.id,d.applicantName,d.displayReference]
   .filter(Boolean).join(" ").toLowerCase()
   .includes(search.trim().toLowerCase())
 );
 async function api(id?:string){const r=await fetch("/api/admin/invitations"+(id?"?id="+encodeURIComponent(id):""),{cache:"no-store"});const j=await r.json();if(!r.ok||!j.ok)throw Error("Invitation workspace unavailable");return j.result;}
 async function refresh(){setDrafts(await api());}
 useEffect(()=>{refresh().catch(()=>setMessage("Invitation workspace unavailable. Check the configured workflow and migration."));},[]);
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

  if(f.key==="pinCode")return <div key={f.key} className="space-y-2">
 <label className="block text-sm font-semibold">
 PIN / postal code
 <input className={control} value={value}
 maxLength={20} autoComplete="postal-code"
 onChange={e=>onChange(e.target.value)}/>
 </label>
 <PostalLookup
 pin={value.trim()}
 country={profile.country??""}
 state={profile.state??""}
 city={profile.city??""}
 onSelect={(state,city)=>setProfile(previous=>({
  ...previous,state,city,country:previous.country||"India"
 }))}/>
 </div>;

  if(f.key==="specialization")return <SpecializationControl key={f.key} value={value} onChange={onChange}/>;

  if(f.key==="recommenderCapacity")return <CapacityControl key={f.key} value={value} onChange={onChange}/>;
  return <label key={f.key} className={"block text-sm font-semibold "+(f.long?"sm:col-span-2":"")}>{f.label}{f.required?" *":""}{opts?<select className={control} value={value} onChange={e=>onChange(e.target.value)}><option value="">Select</option>{opts.map(x=><option key={x}>{x}</option>)}</select>:f.long?<textarea className={control} rows={3} maxLength={2000} value={value} onChange={e=>onChange(e.target.value)}/>:<input className={control} autoComplete="off" type={f.type??"text"} value={value} maxLength={255} min={f.type==="number"?0:undefined} max={f.type==="number"?90:undefined} onChange={e=>onChange(e.target.value)}/>}</label>;
 }
 const update=(k:keyof ExemptionEvidence,v:string)=>setEvidence(old=>({...old,[k]:v}) as ExemptionEvidence);
 return <main className="v4-admin-workspace w-full min-w-0 max-w-6xl mx-auto p-4 md:p-8 space-y-5"><header className="rounded-xl bg-[#102b40] text-white p-6"><p className="text-sm text-[#e4cc98]">Institutional Administration</p><h1 className="text-2xl font-bold">Invitation-based empanelment</h1><p className="mt-2 text-sm">Staging intake workspace. Draft only; no appointment or email is issued.</p></header>
 <section className="bg-white border rounded-xl p-4 md:p-6"><div className="flex flex-wrap gap-3 items-center justify-between"><h2 className="font-bold text-lg">Invitation drafts</h2><button type="button" disabled={busy} onClick={start} className="bg-[#102b40] text-white px-4 py-3 rounded-lg">Invite to be an Arbitrator</button></div>
 <p className="text-sm mt-2">Drafts remain separate from submitted applications until the Registrar completes the controlled handover.</p>
 <label className="block mt-4 text-sm font-semibold">
 Search applicant or reference
 <input className={control} value={search}
 onChange={e=>setSearch(e.target.value)}
 placeholder="Applicant name or reference"/>
 </label>
 <p className="text-sm mt-2">
 Showing {filteredDrafts.length} of {drafts.length} loaded drafts
 </p>
 <ul className="mt-4 space-y-2">{filteredDrafts.map((d,i)=><li key={d.id}><button disabled={busy} className="border rounded p-3 w-full text-left break-all" onClick={()=>void load(d.id)}><strong>{i+1}. {d.applicantName??"Invitation draft"}</strong>
 <span className="block text-sm font-semibold">
 {d.displayReference??d.id}
 </span><span className="block text-sm">Revision {d.revision} · {date(d.updatedAt)}</span></button></li>)}</ul>{!filteredDrafts.length&&<p className="text-sm mt-3">
 {drafts.length?"No matching loaded drafts.":"No invitation drafts."}
 </p>}</section>
 {editing&&<section className="bg-white border rounded-xl p-4 md:p-6 space-y-4">
 <h2 className="text-lg font-bold">
 {current?"Edit invitation draft":"New invitation draft"}
 </h2>
 {current&&<div className="border rounded-lg p-3 bg-slate-50">
 <p className="text-xs">Invitation reference</p>
 <strong className="break-all">
 {current.displayReference??current.id}
 </strong>
 </div>}
 <p className="text-sm">Use only authorized records. Never enter real personal information into a test environment. Profile information is encrypted at rest.</p>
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
