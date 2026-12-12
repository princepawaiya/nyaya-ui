"use client";
import {useState,useEffect,useRef,useEffectEvent} from "react";
type Paper={durationMinutes:number;questions:{id:string;prompt:string;options:string[]}[]};
export default function OfficialExam(){
 const [reference,setReference]=useState(""),[code,setCode]=useState(""),[state,setState]=useState(""),[paper,setPaper]=useState<Paper|null>(null),[answers,setAnswers]=useState<Record<string,number>>({}),[index,setIndex]=useState(0),[deadline,setDeadline]=useState(0),[now,setNow]=useState(0),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const inFlight=useRef(false);
 const attemptId=useRef<string|undefined>(undefined);
 const [attemptNumber,setAttemptNumber]=useState(1);
 const pending=useRef<Record<string,number>>({});
 async function request(action:"status"|"start"|"save"|"submit",patch?:Record<string,number>){
 if(inFlight.current)return;
 inFlight.current=true;setBusy(true);setMessage("");
 const sent={...(patch??pending.current)};
 try{
 const r=await fetch("/api/applicant/official-assessment",{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",signal:AbortSignal.timeout(15000),body:JSON.stringify({reference:reference.trim(),code:code.trim(),action,attemptId:attemptId.current,confirmed:action!=="status",...(["save","submit"].includes(action)?{answers:sent}:{})})});
 const b=await r.json();if(!r.ok)throw Error(b.message??"Assessment unavailable");
 if(action==="save"||action==="submit"){for(const [id,value] of Object.entries(sent))if(pending.current[id]===value)delete pending.current[id];}
 if(b.attemptId){if(attemptId.current&&attemptId.current!==b.attemptId){pending.current={};setAnswers({});setPaper(null);setIndex(0);}attemptId.current=b.attemptId;setAttemptNumber(b.attemptNumber??1);}
 setState(b.state);
 if(b.state==="started"){if(b.paper)setPaper(b.paper);if(b.answers)setAnswers({...b.answers,...pending.current});const t=Date.now();setNow(t);setDeadline(t+Number(b.remainingMs));setMessage(Object.keys(pending.current).length?"Answers not yet saved. Keep this page open.":"All answers saved.");}
 else if(["submitted","expired","revoked"].includes(b.state)){setPaper(null);setAnswers({});pending.current={};setCode("");setDeadline(0);}
 }catch(e){setMessage(e instanceof Error?e.message:"Connection failed. Retry without closing this page.");}
 finally{inFlight.current=false;setBusy(false);}
 }
 useEffect(()=>{if(state!=="started")return;const timer=window.setInterval(()=>setNow(Date.now()),250);return()=>window.clearInterval(timer);},[state]);
 const seconds=Math.max(0,Math.ceil((deadline-now)/1000));
 const q=paper?.questions[index];
 const answered=paper?.questions.filter(x=>Object.prototype.hasOwnProperty.call(answers,x.id)).length??0;
 const locked=busy||seconds===0;
 // Retry failed saves and synchronize timeout without storing credentials in the browser.
 const synchronize=useEffectEvent(()=>{if(Date.now()>=deadline)void request("status");else if(Object.keys(pending.current).length)void request("save");});
 useEffect(()=>{
  if(state!=="started")return;
  const timer=window.setInterval(synchronize,2000);
  return()=>window.clearInterval(timer);
 },[state]);
 const button="rounded px-4 py-3 border disabled:opacity-40";
 const primary=button+" bg-[#102b40] text-white";
 return <div className="space-y-5">
 <p className="text-sm">Official institutional assessment. Use your application reference and confidential tracking access code. Do not share your code.</p>
 {!paper&&!["submitted","expired","revoked"].includes(state)&&<form className="bg-white rounded-xl border p-5 space-y-3" onSubmit={e=>{e.preventDefault();void request("status");}}>
 <label className="block">Application reference<input required autoComplete="off" value={reference} disabled={busy||state==="authorized"} onChange={e=>setReference(e.target.value)} className="block border rounded p-3 w-full" /></label>
 <label className="block">Confidential access code<input required type="password" autoComplete="off" value={code} disabled={busy||state==="authorized"} onChange={e=>setCode(e.target.value)} className="block border rounded p-3 w-full"/></label>
 <button disabled={busy||state==="authorized"} className={primary}>Check examination access</button>
 </form>}
 {state==="not_authorized"&&<p>No official examination has been authorized. Contact the institution.</p>}
 {state==="authorized"&&<section className="bg-white rounded-xl border p-5 space-y-3"><h2 className="font-bold">Ready to begin</h2><p>20 questions · 30 minutes · qualifying marks 16/20 · Authorized attempt {attemptNumber}. No negative marking.</p><p>The server timer starts immediately when you begin. Keep this page open and submit before time expires. Answers are saved to the server after each selection. Wait for “All answers saved” before refreshing or closing. Re-enter your reference and access code to restore saved answers; the timer continues. At timeout, saved answers are scored automatically.</p><button disabled={busy} className={primary} onClick={()=>{if(window.confirm("Start the official examination now? The timer cannot be paused."))void request("start");}}>Start official examination</button></section>}
 {state==="started"&&paper&&q&&<section className="bg-white rounded-xl border p-5 space-y-5">
 <div className="flex flex-wrap justify-between items-center gap-3"><strong>Question {index+1} of {paper.questions.length}</strong><strong role="timer" className={seconds<120?"text-red-700 tabular-nums":"tabular-nums"}>{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,"0")} remaining</strong><span>{answered}/{paper.questions.length} answered</span></div>
 <div className="flex flex-wrap gap-2">{paper.questions.map((item,i)=><button key={item.id} type="button" aria-label={"Question "+(i+1)+(answers[item.id]!==undefined?", answered":"")} aria-current={i===index?"step":undefined} disabled={busy} className={"border rounded px-3 py-2 "+(i===index?"bg-[#102b40] text-white":answers[item.id]!==undefined?"bg-green-100":"")} onClick={()=>setIndex(i)}>{i+1}</button>)}</div>
 <fieldset disabled={locked} className="space-y-3"><legend className="font-semibold mb-3">{q.prompt}</legend>{q.options.map((option,i)=><label key={i} className="flex gap-3 items-start border rounded p-3 cursor-pointer"><input className="mt-1" type="radio" name={q.id} checked={answers[q.id]===i} onChange={()=>{pending.current={...pending.current,[q.id]:i};setAnswers(prev=>({...prev,[q.id]:i}));void request("save",pending.current);}}/><span>{option}</span></label>)}</fieldset>
 <div className="flex flex-wrap gap-3"><button className={button} disabled={busy||index===0} onClick={()=>setIndex(i=>i-1)}>Previous</button><button className={button} disabled={busy||index===paper.questions.length-1} onClick={()=>setIndex(i=>i+1)}>Next</button><button className={primary} disabled={locked} onClick={()=>{if(window.confirm("Submit "+answered+" of "+paper.questions.length+" answers? Submission is final."))void request("submit");}}>Submit final answers</button><button className={button} disabled={busy} onClick={()=>void request("status")}>Sync examination status</button></div>
 {seconds===0&&<p role="alert" className="text-red-700">Time has ended. Saved answers are being scored automatically. Late changes are not accepted.</p>}
 </section>}
 {state==="submitted"&&<p role="status" className="bg-white border rounded p-5">Your official assessment has been submitted and recorded. Contact the institution for further steps.</p>}
 {state==="expired"&&<p role="alert">The examination time has expired. Your saved answers have been scored and recorded. Contact the institution for further steps.</p>}
 {state==="revoked"&&<p role="alert">Examination authorization is no longer active.</p>}
 <p role="status" className="text-sm">{busy?"Processing…":message}</p>
 </div>;
}

