import {randomInt} from "node:crypto";
const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
export function newAccessCode(){return Array.from({length:12},()=>alphabet[randomInt(alphabet.length)]).join("");}
export function referenceYear(iso:string){return Number(new Intl.DateTimeFormat("en-GB",{year:"numeric",timeZone:"Asia/Kolkata"}).format(new Date(iso)));}
export function formatReference(year:number,firstName:string,serial:number){
 if(!Number.isSafeInteger(year)||year<1000||year>9999||!Number.isSafeInteger(serial)||serial<1||serial>999999999999)throw Error("Invalid reference sequence");
 const name=firstName.normalize("NFKD").replace(/[^A-Za-z0-9]/g,"").toUpperCase().slice(0,24)||"APPLICANT";
 return "SAM-"+year+"-"+name+"-"+String(serial).padStart(3,"0");
}
