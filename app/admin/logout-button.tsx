"use client";
import {useState} from "react";
export default function LogoutButton(){
 const [error,setError]=useState(""),[busy,setBusy]=useState(false);
 async function logout(){setBusy(true);setError("");try{const r=await fetch("/api/admin/logout",{method:"POST"});if(!r.ok)throw new Error();window.location.replace("/admin/login");}catch{setError("Sign-out could not be confirmed. Please retry.");}finally{setBusy(false);}}
 return <div><button disabled={busy} onClick={logout} className="w-full text-left border border-white/40 rounded-lg px-4 py-2 hover:bg-white/10 disabled:opacity-50">Sign out</button>{error&&<p role="alert">{error}</p>}</div>;
}
