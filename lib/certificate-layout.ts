import {PDFDocument,StandardFonts,rgb,type PDFFont,type PDFImage} from "pdf-lib";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import type {Signatory} from "./institutional-options";
export type CertificateData={name:string;panel:string;panelNumber:string;certificateNumber:string;startDate:string;endDate:string;signatories:Signatory[];preview?:boolean};
export async function renderEmpanelmentCertificate(d:CertificateData){
 const doc=await PDFDocument.create(), W=841.89,H=595.28,p=doc.addPage([W,H]);
 const navy=rgb(.025,.13,.23),gold=rgb(.72,.48,.08),ivory=rgb(.99,.98,.95),pale=rgb(.97,.90,.74);
 const regular=await doc.embedFont(StandardFonts.TimesRoman),bold=await doc.embedFont(StandardFonts.TimesRomanBold),italic=await doc.embedFont(StandardFonts.TimesRomanBoldItalic);
 const center=(s:string,x:number,y:number,max:number,size:number,font:PDFFont=regular,color=navy)=>{
  while(size>7&&font.widthOfTextAtSize(s,size)>max)size-=.25;
  if(font.widthOfTextAtSize(s,size)>max)throw Error("Certificate text exceeds layout");
  p.drawText(s,{x:x-font.widthOfTextAtSize(s,size)/2,y,size,font,color});
 };
 const line=(x1:number,y:number,x2:number)=>p.drawLine({start:{x:x1,y},end:{x:x2,y},thickness:.8,color:gold});
 const img=(im:PDFImage,x:number,y:number,w:number,h:number,opacity=1)=>{const k=Math.min(w/im.width,h/im.height),ww=im.width*k,hh=im.height*k;p.drawImage(im,{x:x-ww/2,y:y+(h-hh)/2,width:ww,height:hh,opacity});};
 const assets=join(process.cwd(),"public");
 const [sam,foundation,nlu]=await Promise.all([readFile(join(assets,"Samanjasya - Final Logo.png")).then(v=>doc.embedPng(v)),readFile(join(assets,"NLUD-Foundation-Logo.jpg")).then(v=>doc.embedJpg(v)),readFile(join(assets,"NLU-Delhi-Logo.jpg")).then(v=>doc.embedJpg(v))]);
 p.drawRectangle({x:0,y:0,width:W,height:H,color:navy});
 p.drawRectangle({x:13,y:13,width:W-26,height:H-26,color:ivory,borderColor:gold,borderWidth:2});
 p.drawRectangle({x:19,y:19,width:W-38,height:H-38,borderColor:gold,borderWidth:.6});
 center("INCUBATED UNDER THE AEGIS OF",171,553,225,11,bold);
 center("IN COLLABORATION WITH",671,553,225,11,bold);
 img(foundation,171,448,110,100);img(nlu,671,448,105,100);img(sam,W/2,466,210,100);
 center("SAMANJASYA ARBITRATION MEDIATION AND ODR COUNCIL",W/2,448,320,11,bold);
 center("ARBITRATION  |  MEDIATION  |  ONLINE DISPUTE RESOLUTION",W/2,431,325,10);
 center("Where Resolution Begins with Choice.",W/2,412,340,14,italic,gold);
 p.drawRectangle({x:112,y:350,width:W-224,height:45,color:navy,borderColor:gold,borderWidth:2});
 center("CERTIFICATE OF EMPANELMENT",W/2,363,W-250,28,bold,ivory);
 line(280,341,562);
 center("This is to certify that",W/2,319,650,16);
 center(d.name,W/2,282,650,34,italic);
 line(265,269,577);
 const role=d.panel==="Mediator"?"a Mediator":"an Arbitrator";
 center("has been empanelled with Samanjasya Arbitration, Mediation & ODR Council (Samanjasya ODR)",W/2,244,745,14);
 center("as "+role+", in accordance with its Empanelment Rules and applicable policies.",W/2,225,745,14);
 const date=(s:string)=>new Date(s+"T00:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"});
 const boxes=[["CLASSIFICATION",d.panel],["PANEL NUMBER",d.panelNumber],["CERTIFICATE NUMBER",d.certificateNumber],["VALIDITY","From "+date(d.startDate),"to "+date(d.endDate)]];
 const bw=174,gap=10,left=(W-4*bw-3*gap)/2;
 boxes.forEach((b,i)=>{const x=left+i*(bw+gap);p.drawRectangle({x,y:132,width:bw,height:72,borderColor:gold,borderWidth:.8});p.drawRectangle({x,y:183,width:bw,height:21,color:pale});center(b[0],x+bw/2,189,bw-8,11,bold);const value=b[1];if(i===0&&value.length>25){const words=value.split(" ");let first="",second="";for(const word of words){if(!second&&(first+" "+word).trim().length<=25)first=(first+" "+word).trim();else second=(second+" "+word).trim();}center(first,x+bw/2,161,bw-10,13);center(second,x+bw/2,145,bw-10,13);}else{center(value,x+bw/2,b[2]?161:153,bw-8,i===2?9:12);if(b[2])center(b[2],x+bw/2,145,bw-8,12);}});
 // Decorative institutional seal, not a cryptographic signature.
 const sealX=W-49,sealY=310,sealR=24;
 p.drawCircle({x:sealX,y:sealY,size:sealR,borderColor:gold,borderWidth:1.5,color:ivory});
 p.drawCircle({x:sealX,y:sealY,size:sealR-4,borderColor:navy,borderWidth:.6});
 center("SAMANJASYA",sealX,sealY+5,37,6,bold);
 center("ODR",sealX,sealY-5,35,10,bold);
 center("SEAL",sealX,sealY-14,30,5,bold);
 const sw=730/d.signatories.length;
 d.signatories.forEach((s,i)=>{const x=(W-730)/2+sw*i,mid=x+sw/2;center(s.name,mid,88,sw-20,18,italic);line(x+12,82,x+sw-12);center(s.name,mid,65,sw-20,12,bold);center(s.title,mid,50,sw-20,11);center("(Samanjasya ODR)",mid,36,sw-20,10);});
 center("Typeset authorization names; not handwritten or digital signatures.",W/2,23,730,7,regular);
 if(d.preview){p.drawText("DRAFT - NOT ISSUED",{x:215,y:211,size:32,font:bold,color:rgb(.65,.12,.12),opacity:.25});}
 doc.setTitle("Certificate of Empanelment");doc.setAuthor("Samanjasya ODR");
 return doc.save();
}
