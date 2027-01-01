import "server-only";
import {createConnection} from "node:net";
import {createInterface} from "node:readline";
import {createHash} from "node:crypto";
import {communicationSender,syntheticRecipient} from "./communication-isolation";
import {syntheticSmtpEnabled,syntheticSmtpHost,syntheticSmtpPort} from "./synthetic-mail-isolation";
export type SyntheticMail={id:string;to:string;subject:string;body:string;pdf?:Buffer;sha256?:string};
const encoded=(v:string|Buffer)=>Buffer.from(v).toString("base64").match(/.{1,76}/g)?.join("\r\n")??"";
export function syntheticMime(m:SyntheticMail){
 if(!syntheticSmtpEnabled()||!syntheticRecipient(m.to)||!/^[a-f0-9-]{36}$/i.test(m.id)||!m.subject||m.subject.length>255||/[\r\n]/.test(m.subject)||!m.body||m.body.length>16000)throw Error("Synthetic message unavailable");
 const headers=["From: "+communicationSender,"To: "+m.to,"Subject: =?UTF-8?B?"+Buffer.from(m.subject).toString("base64")+"?=","Date: "+new Date().toUTCString(),"Message-ID: <"+m.id+"@synthetic.example.invalid>","MIME-Version: 1.0"];
 if(!m.pdf)return [...headers,"Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",encoded(m.body)].join("\r\n");
 if(m.pdf.length>8*1024*1024||m.pdf.subarray(0,5).toString()!=="%PDF-"||createHash("sha256").update(m.pdf).digest("hex")!==m.sha256)throw Error("Certificate evidence unavailable");
 const boundary="sam-"+m.id;
 return [...headers,'Content-Type: multipart/mixed; boundary="'+boundary+'"',"","--"+boundary,"Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",encoded(m.body),"--"+boundary,'Content-Type: application/pdf; name="empanelment-certificate.pdf"','Content-Disposition: attachment; filename="empanelment-certificate.pdf"',"Content-Transfer-Encoding: base64","",encoded(m.pdf),"--"+boundary+"--"].join("\r\n");
}
// Restricted SMTP subset for the disposable local capture server. No TLS/auth/relay or DNS resolution.
export async function transmitSyntheticMail(m:SyntheticMail){
 const mime=syntheticMime(m);
 if(!syntheticSmtpEnabled())throw Error("Synthetic SMTP disabled");
 const socket=createConnection({host:syntheticSmtpHost,port:syntheticSmtpPort});
 const lines=createInterface({input:socket,crlfDelay:Infinity});
 const iterator=lines[Symbol.asyncIterator]();
 let failed=false;
 socket.on("error",()=>{failed=true;lines.close();});
 lines.on("error",()=>{failed=true;lines.close();});
 const timer=setTimeout(()=>{failed=true;socket.destroy();lines.close();},5000);
 const reply=async(expected:number)=>{
  for(let i=0;i<20;i++){
   const next=await iterator.next();
   if(next.done||failed||next.value.length>2048)throw Error("SMTP response unavailable");
   const r=/^(\d{3})([ -])/.exec(next.value);
   if(!r||Number(r[1])!==expected)throw Error("SMTP response rejected");
   if(r[2]===" "){if(expected===220&&next.value!=="220 SAMANJASYA-SYNTHETIC-CAPTURE")throw Error("Capture server identity required");return;}
  }
  throw Error("SMTP response too long");
 };
 const write=(v:string)=>{if(failed||!syntheticSmtpEnabled())throw Error("SMTP unavailable");socket.write(v+"\r\n");};
 try{
  await reply(220);write("EHLO synthetic.example.invalid");await reply(250);
  write("MAIL FROM:<"+communicationSender+">");await reply(250);
  write("RCPT TO:<"+m.to+">");await reply(250);
  write("DATA");await reply(354);
  write(mime.replace(/^\./gm,"..")+"\r\n.");await reply(250);
  // Final 250 is the only positive transport acknowledgement. No claim of external delivery.
  socket.end("QUIT\r\n");
 }finally{clearTimeout(timer);lines.close();socket.destroy();}
}
