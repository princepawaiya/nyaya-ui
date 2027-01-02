// GoDaddy Professional Email/Titan. No live activation or SMTP credentials in CI.
import {connect} from "node:tls";
import {mailMode,liveDispatchEnabled,normalizeMailAddress,subjectAndBody,validateRecipient,validateOfficialSender} from "./v41-mail-policy";
export interface SmtpChannel {
 command(line:string,expected:number[]):Promise<void>;
 data(content:string):Promise<void>;
}
export type Attachment={name:string;bytes:Buffer};
export type MailMessage={from:string;to:string;subject:string;body:string;attachments:Attachment[]};
const b64=(s:string|Buffer)=>(typeof s==="string"?Buffer.from(s):s).toString("base64").match(/.{1,76}/g)?.join("\r\n")||"";
export function mimeMessage(m:MailMessage,boundary:string){
 const from=normalizeMailAddress(m.from),to=normalizeMailAddress(m.to);
 const {subject,body}=subjectAndBody(m.subject,m.body);
 if(!/^[a-zA-Z0-9]{32,80}$/.test(boundary)||m.attachments.length>3)throw Error("Invalid message");
 let total=0;
 const pieces=m.attachments.map(a=>{
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,100}\.pdf$/i.test(a.name)||!Buffer.isBuffer(a.bytes)||a.bytes.subarray(0,5).toString()!=="%PDF-")throw Error("Invalid attachment");
  total+=a.bytes.length;
  return ['--'+boundary,'Content-Type: application/pdf; name="'+a.name+'"','Content-Disposition: attachment; filename="'+a.name+'"','Content-Transfer-Encoding: base64','',b64(a.bytes)].join("\r\n");
 });
 if(total>5*1024*1024)throw Error("Attachment limit exceeded");
 return ['From: '+from,'To: '+to,'Subject: =?UTF-8?B?'+Buffer.from(subject).toString("base64")+'?=','MIME-Version: 1.0','Content-Type: multipart/mixed; boundary="'+boundary+'"','',
 '--'+boundary,'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',b64(body),...pieces,'--'+boundary+'--',''].join("\r\n");
}
// No MAIL, RCPT or DATA commands are used for feasibility verification.
async function authenticate(c:SmtpChannel,username:string,password:string){
 const user=normalizeMailAddress(username);
 if(!password||password.length>1024||/[\x00\r\n]/.test(password))throw Error("Invalid SMTP credential");
 await c.command("EHLO samanjasya.com",[250]);
 await c.command("AUTH PLAIN "+Buffer.from("\0"+user+"\0"+password).toString("base64"),[235]);
}
export async function verifySmtpSession(c:SmtpChannel,username:string,password:string){await authenticate(c,username,password);await c.command("QUIT",[221]);}
async function envelope(c:SmtpChannel,m:MailMessage,boundary:string,mode:"synthetic"|"live"){
 const from=validateOfficialSender(m.from,mode),to=validateRecipient(m.to,mode);
 const content=mimeMessage(m,boundary);
 await c.command("MAIL FROM:<"+from+">",[250]);
 await c.command("RCPT TO:<"+to+">",[250,251]);
 await c.command("DATA",[354]);
 await c.data(content);
}
export async function syntheticMessage(c:SmtpChannel,m:MailMessage,boundary:string){return envelope(c,m,boundary,"synthetic");}
// Authenticated synthetic transport exercises the same protocol as the provider adapter.
export async function syntheticAuthenticatedMessage(c:SmtpChannel,m:MailMessage,boundary:string,password:string){
 validateRecipient(m.to,"synthetic");validateOfficialSender(m.from,"synthetic");
 await authenticate(c,m.from,password);await envelope(c,m,boundary,"synthetic");try{await c.command("QUIT",[221]);}catch{/* already accepted */}
}
// External adapter is deliberately not attached to any web route or worker in this staging increment.
async function titanSession<T>(username:string,work:(c:SmtpChannel)=>Promise<T>,probe=false){
 if(mailMode()!=="live"&&!(probe&&process.env.SAMANJASYA_V41_SMTP_PROBE_ONLY==="true"))throw Error("SMTP verification not activated");
 validateOfficialSender(username,"live");
 const socket=connect({host:"smtpout.secureserver.net",port:465,servername:"smtpout.secureserver.net",rejectUnauthorized:true,minVersion:"TLSv1.2"});
 let buffer="",pending:((v:number)=>void)|undefined,fail:((e:Error)=>void)|undefined;
 let terminal:Error|undefined;
 const abort=()=>{terminal=Error("SMTP verification failed");fail?.(terminal);socket.destroy();};
 socket.setTimeout(15000,abort);
 const deadline=setTimeout(abort,30000);
 socket.on("error",abort);
 socket.on("close",()=>{abort();});
 const responses:number[]=[];
 let multiline:number|undefined;
 socket.on("data",(chunk:Buffer)=>{
  buffer+=chunk.toString("ascii");
  if(buffer.length>65536){abort();return;}
  let i:number;
  while((i=buffer.indexOf("\r\n"))>=0){
   const line=buffer.slice(0,i);buffer=buffer.slice(i+2);
   const match=/^(\d{3})([ -])/.exec(line);
   if(!match){abort();return;}
   const code=Number(match[1]);
   if(multiline!==undefined&&multiline!==code){abort();return;}
   if(match[2]==="-"){multiline=code;continue;}
   multiline=undefined;
   if(pending){const resolve=pending;pending=undefined;fail=undefined;resolve(code);}
   else{responses.push(code);if(responses.length>4){abort();return;}}
  }
 });
 const read=():Promise<number>=>{
  if(terminal)return Promise.reject(terminal);
  if(responses.length)return Promise.resolve(responses.shift()!);
  return new Promise((resolve,reject)=>{pending=resolve;fail=reject;});
 };
 const channel:SmtpChannel={
  async command(line,expected){if(/[\r\n]/.test(line))throw Error("Invalid SMTP command");socket.write(line+"\r\n");if(!expected.includes(await read()))throw Error("SMTP command rejected");},
  async data(content){
   if(!content.endsWith("\r\n"))throw Error("Invalid SMTP data");
   socket.write(content.replace(/(^|\r\n)\./g,"$1..")+".\r\n");
   if(await read()!==250)throw Error("SMTP acceptance not confirmed");
  }
 };
 try{
  await new Promise<void>((resolve,reject)=>{socket.once("secureConnect",resolve);socket.once("error",()=>reject(Error("SMTP TLS connection failed")));socket.once("close",()=>reject(Error("SMTP connection closed")));});
  if(await read()!==220)throw Error("SMTP greeting rejected");
  return await work(channel);
 }finally{clearTimeout(deadline);socket.destroy();}
}

export async function verifyTitanMailbox(username:string,password:string){
 return titanSession(username,c=>verifySmtpSession(c,username,password),true);
}
// A pre-DATA failure cannot have submitted the message. Once DATA bytes may
// have left the process, loss of the final reply must never trigger a retry.
export class DispatchTransportError extends Error{
 constructor(readonly outcome:"failed"|"uncertain"){super("SMTP delivery not confirmed");}
}
export function smtpPassword(address:string,e:Record<string,string|undefined>=process.env){
 const key=validateOfficialSender(address,"live");
 let config:unknown;try{config=JSON.parse(e.SAMANJASYA_V41_SMTP_CREDENTIALS??"");}catch{throw Error("SMTP credentials unavailable");}
 if(!config||typeof config!=="object"||Array.isArray(config)||!Object.hasOwn(config,key))throw Error("SMTP credentials unavailable");
 const password=(config as Record<string,unknown>)[key];
 if(typeof password!=="string"||!password||password.length>1024||/[\x00\r\n]/.test(password))throw Error("SMTP credentials unavailable");
 return password;
}
export async function deliverTitanMessage(m:MailMessage,boundary:string,password:string){
 if(!liveDispatchEnabled())throw Error("SMTP delivery not activated");
 validateOfficialSender(m.from,"live");validateRecipient(m.to,"live");mimeMessage(m,boundary);
 let dataStarted=false;
 try{return await titanSession(m.from,async c=>{
  await authenticate(c,m.from,password);
  await envelope({command:(line,expected)=>c.command(line,expected),data:async content=>{dataStarted=true;await c.data(content);}},m,boundary,"live");
  try{await c.command("QUIT",[221]);}catch{/* provider already accepted DATA */}
  return "accepted" as const;
 });}catch{throw new DispatchTransportError(dataStarted?"uncertain":"failed");}
}
