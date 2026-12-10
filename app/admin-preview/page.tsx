"use client";
import { useState } from "react";
const records = [
 {ref:"DEMO-001",name:"Sample Applicant A",status:"Received",experience:8},
 {ref:"DEMO-002",name:"Sample Applicant B",status:"Screening",experience:17},
 {ref:"DEMO-003",name:"Sample Applicant C",status:"Assessment",experience:12},
 {ref:"DEMO-004",name:"Sample Applicant D",status:"Training",experience:20},
 {ref:"DEMO-005",name:"Sample Applicant E",status:"Approved",experience:24}
];
const stages=["Received","Screening","Assessment","Training","Approved","Rejected","Withdrawn"];
export default function AdminPreview(){
 const [stage,setStage]=useState("All");
 const [search,setSearch]=useState("");
 const [selected,setSelected]=useState<string|null>(null);
 const filtered=records.filter(r=>(stage==="All"||r.status===stage)&&(r.name+" "+r.ref).toLowerCase().includes(search.toLowerCase()));
 const active=records.find(r=>r.ref===selected);
 return <main className="min-h-screen bg-[#faf7ef] text-[#102b40]">
 <header className="bg-[#102b40] text-white p-6"><div className="max-w-7xl mx-auto flex flex-wrap items-center gap-4"><img src="/Samanjasya%20-%20Final%20Logo.png" alt="Samanjasya ODR" className="h-16 bg-white rounded p-1"/><div className="flex-1"><p className="text-xs tracking-widest text-[#d9c49b]">SAMANJASYA ODR</p><h1 className="text-2xl font-bold">Institutional Administration</h1></div><a href="/" className="underline text-sm">Public portal</a></div></header>
 <div className="max-w-7xl mx-auto p-6 space-y-6">
 <p className="border border-[#d9c49b] rounded-xl bg-white p-4 text-sm">Demonstration only. All records are fictional. No live applicant data, administrative privileges or production actions are available.</p>
 <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">{["All",...stages].map(s=><button key={s} onClick={()=>setStage(s)} className={"text-left bg-white border rounded-xl p-5 "+(stage===s?"border-[#a58b50] ring-1 ring-[#a58b50]":"border-gray-200")}><p className="text-sm">{s==="All"?"Total applications":s}</p><p className="text-3xl font-bold mt-2">{records.filter(r=>s==="All"||r.status===s).length}</p></button>)}</section>
 <section className="bg-white border rounded-xl p-5"><h2 className="text-xl font-bold mb-4">Application register</h2><label className="block text-sm mb-2" htmlFor="search">Search demonstration records</label><input id="search" value={search} onChange={e=>setSearch(e.target.value)} className="border rounded-lg p-3 w-full mb-4" placeholder="Reference or applicant name"/>
 <div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead><tr className="border-b"><th className="p-3">Reference</th><th className="p-3">Applicant</th><th className="p-3">Experience</th><th className="p-3">Status</th><th className="p-3">Details</th></tr></thead><tbody>{filtered.map(r=><tr key={r.ref} className="border-b"><td className="p-3">{r.ref}</td><td className="p-3">{r.name}</td><td className="p-3">{r.experience} years</td><td className="p-3">{r.status}</td><td className="p-3"><button className="underline" onClick={()=>setSelected(r.ref)}>View</button></td></tr>)}</tbody></table>{!filtered.length&&<p className="p-4">No matching demonstration records.</p>}</div></section>
 {active&&<section className="bg-white border rounded-xl p-5"><button className="float-right underline" onClick={()=>setSelected(null)}>Close</button><h2 className="font-bold text-xl">{active.name}</h2><p>{active.ref} · {active.status}</p><p className="mt-3 text-sm">Document verification, consent evidence, assessment, training and approval actions require authenticated production services. No actions are enabled in this preview.</p></section>}
 <section className="grid md:grid-cols-3 gap-4">{["Document scrutiny","Digital acceptance records","Assessment and training","Empanelled arbitrator directory","Certificate issuance","Institutional audit trail"].map(t=><article key={t} className="bg-white border rounded-xl p-5"><h3 className="font-semibold">{t}</h3><p className="text-sm text-gray-600 mt-2">Pending secure backend integration</p></article>)}</section>
 </div></main>
}
