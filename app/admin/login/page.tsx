"use client";
import { useState, type FormEvent } from "react";
export default function AdminLogin(){
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 async function login(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy)return;
  const form=e.currentTarget,data=new FormData(form);
  setBusy(true);setError("");
  try{
   const response=await fetch("/api/admin/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:data.get("email"),password:data.get("password"),code:data.get("code")})});
   if(!response.ok)throw new Error();
   window.location.replace("/admin");
  }catch{setError("Login unavailable or credentials invalid. Please try again later.");form.reset();}
  finally{setBusy(false);}
 }
 return <main className="min-h-screen bg-[#faf7ef] text-[#102b40] flex items-center justify-center p-6"><section className="w-full max-w-md bg-white rounded-2xl border border-[#d8c49c] p-8 shadow-sm">
 <img src="/Samanjasya%20-%20Final%20Logo.png" alt="Samanjasya ODR" className="h-20 w-auto mx-auto object-contain"/>
 <h1 className="text-2xl font-bold text-center mt-5">Institutional Administration</h1><p className="text-center text-sm mt-2 mb-6">Authorised personnel only</p>
 <form onSubmit={login} className="space-y-4">
 <label className="block">Email<input name="email" type="email" autoComplete="username" required maxLength={254} className="block w-full border rounded-lg p-3 mt-1"/></label>
 <label className="block">Password<input name="password" type="password" autoComplete="current-password" required maxLength={256} className="block w-full border rounded-lg p-3 mt-1"/></label>
 <label className="block">Authenticator code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required className="block w-full border rounded-lg p-3 mt-1"/></label>
 {error&&<p role="alert" className="text-red-700 text-sm">{error}</p>}
 <button disabled={busy} className="w-full bg-[#102b40] text-white rounded-lg p-3 disabled:opacity-50">{busy?"Verifying…":"Secure sign in"}</button>
 </form><a href="/admin/enroll" className="block text-center underline mt-4">Activate invited account</a><a href="/" className="block text-center underline text-sm mt-6">Return to empanelment portal</a></section></main>;
}
