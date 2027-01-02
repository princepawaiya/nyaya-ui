// GoDaddy Professional Email/Titan. No live activation or SMTP credentials in CI.
import {connect} from "node:tls";
import {mailMode,normalizeMailAddress,subjectAndBody,validateRecipient,validateOfficialSender} from "./v41-mail-policy";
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
export async function verifySmtpSession(c:SmtpChannel,username:string,password:string){
 const user=normalizeMailAddress(username);
 if(!password||password.length>1024||/[\x00\r\n]/.test(password))throw Error("Invalid SMTP credential");
 await c.command("EHLO samanjasya.com",[250]);
 await c.command("AUTH PLAIN "+Buffer.from("\0"+user+"\0"+password).toString("base64"),[235]);
 await c.command("QUIT",[221]);
}
export async function syntheticMessage(c:SmtpChannel,m:MailMessage,boundary:string){
 const from=validateOfficialSender(m.from,"synthetic"),to=validateRecipient(m.to,"synthetic");
 const content=mimeMessage(m,boundary);
 await c.command("MAIL FROM:<"+from+">",[250]);
 await c.command("RCPT TO:<"+to+">",[250,251]);
 await c.command("DATA",[354]);
 await c.data(content);
}
// Only the SMTP feasibility probe is wired to external transport. Never invoked automatically.
export async function verifyTitanMailbox(username:string,password:string){
 if(mailMode()!=="live")throw Error("SMTP verification not activated");
 validateOfficialSender(username,"live");
 const socket=connect({host:"smtpout.secureserver.net",port:465,servername:"smtpout.secureserver.net",rejectUnauthorized:true,minVersion:"TLSv1.2"});
 let buffer="",pending:((v:number)=>void)|undefined,fail:((e:Error)=>void)|undefined;
 let terminal:Error|undefined;
 const abort=()=>{terminal=Error("SMTP verification failed");fail?.(terminal);socket.destroy();};
 socket.setTimeout(15000,abort);
 const deadline=setTimeout(abort,30000);
 socket.on("error",abort);
 socket.on("close",()=>{if(pending)abort();});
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
  async data(){throw Error("Probe cannot transmit messages");}
 };
 try{
  await new Promise<void>((resolve,reject)=>{socket.once("secureConnect",resolve);socket.once("error",()=>reject(Error("SMTP TLS connection failed")));socket.once("close",()=>reject(Error("SMTP connection closed")));});
  if(await read()!==220)throw Error("SMTP greeting rejected");
  await verifySmtpSession(channel,username,password);
 }finally{clearTimeout(deadline);socket.destroy();}
}
