import {randomInt} from "node:crypto";

export const categories=["arbitration_act","arbitration_rules","mediation_odr","empanelment","ethics"] as const;
export type Category=typeof categories[number];
export type Question={id:string;version:number;category:Category;difficulty:"basic"|"intermediate"|"advanced";prompt:string;options:string[];correctIndex:number;explanation:string;sourceReference:string;sourceVersion:string};
export type Settings={durationMinutes:number;passingMarks:number;maximumAttempts:number};
export type Paper={schemaVersion:1;settings:Settings;questions:Question[]};
export const defaults:Settings={durationMinutes:30,passingMarks:16,maximumAttempts:1};
export const distribution:Record<Category,number>={arbitration_act:10,arbitration_rules:4,mediation_odr:3,empanelment:2,ethics:1};
const valid=(x:unknown,max:number)=>typeof x==="string"&&x.trim().length>0&&x.length<=max;
export function validateQuestion(q:Question){
 if(!q||!valid(q.id,100)||!Number.isSafeInteger(q.version)||q.version<1||!categories.includes(q.category)||!["basic","intermediate","advanced"].includes(q.difficulty)||!valid(q.prompt,4000)||!Array.isArray(q.options)||q.options.length!==4||!q.options.every(o=>valid(o,2000))||new Set(q.options.map(o=>o.trim().toLowerCase())).size!==4||!Number.isInteger(q.correctIndex)||q.correctIndex<0||q.correctIndex>3||!valid(q.explanation,4000)||!valid(q.sourceReference,500)||!valid(q.sourceVersion,200))throw Error("Invalid question");
}
export function validateSettings(s:Settings){
 if(!s||!Number.isInteger(s.durationMinutes)||s.durationMinutes<1||s.durationMinutes>180||!Number.isInteger(s.passingMarks)||s.passingMarks<1||s.passingMarks>20||!Number.isInteger(s.maximumAttempts)||s.maximumAttempts<1||s.maximumAttempts>20)throw Error("Invalid assessment settings");
}
export function shuffle<T>(values:readonly T[]):T[]{
 const out=[...values];for(let i=out.length-1;i>0;i--){const j=randomInt(i+1);[out[i],out[j]]=[out[j],out[i]];}return out;
}
export function generatePaper(approved:readonly Question[],settings:Settings=defaults):Paper{
 validateSettings(settings);
 const ids=new Set<string>(),prompts=new Set<string>();
 for(const q of approved){validateQuestion(q);const prompt=q.prompt.trim().replace(/\s+/g," ").toLowerCase();if(ids.has(q.id)||prompts.has(prompt))throw Error("Duplicate approved question");ids.add(q.id);prompts.add(prompt);}
 const selected=categories.flatMap(category=>{
 const available=approved.filter(q=>q.category===category);
 if(available.length<distribution[category])throw Error("Insufficient approved questions: "+category);
 return shuffle(available).slice(0,distribution[category]);
 });
 const questions=shuffle(selected).map(q=>{const order=shuffle([0,1,2,3]);return {...q,options:order.map(i=>q.options[i]),correctIndex:order.indexOf(q.correctIndex)};});
 return {schemaVersion:1,settings:{...settings},questions};
}
export function candidatePaper(paper:Paper){
 return {schemaVersion:paper.schemaVersion,durationMinutes:paper.settings.durationMinutes,questions:paper.questions.map(q=>({id:q.id,prompt:q.prompt,options:[...q.options]}))};
}
export function scorePaper(paper:Paper,answers:Record<string,number>){
 if(!answers||typeof answers!=="object"||Array.isArray(answers)||paper.questions.length!==20)throw Error("Invalid submission");
 const ids=new Set(paper.questions.map(q=>q.id));
 for(const [id,value] of Object.entries(answers))if(!ids.has(id)||!Number.isInteger(value)||value<0||value>3)throw Error("Invalid answer");
 const score=paper.questions.reduce((n,q)=>n+(Object.prototype.hasOwnProperty.call(answers,q.id)&&answers[q.id]===q.correctIndex?1:0),0);
 return {score,maximumScore:20,outcome:score>=paper.settings.passingMarks?"passed" as const:"failed" as const};
}
