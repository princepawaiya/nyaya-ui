const fields = ["title","firstName","lastName","dob","nationality","phone","email","city","state","designation","organisation","experience","specialization","experienceSummary","totalArbitrations","soleArbitrator","coArbitrator","presidingArbitrator","awardsIssued","casesAsCounsel","domesticArbitration","internationalArbitration","primaryExpertise","secondaryExpertise","otherIndustry","panel","declarationName","declarationDate"] as const;
export const documentCategories = ["photograph","cv","certificates","writingSample","reference1","reference2"] as const;
export const declarations = {
 declarationTruth: "I declare that all information is true and correct.",
 declarationDiscretion: "I understand empanelment is subject to institutional discretion.",
 rulesAccepted: "I confirm that I have read, understood and accepted the Samanjasya ODR Empanelment Rules, 2026, and agree to be bound by the provisions thereof.",
 declarationConsent: "I acknowledge that I have read and understood the Privacy Notice and expressly consent to the collection, verification, retention and processing of my personal information and documents for the specified empanelment and institutional administration purposes."
} as const;
export function validateApplication(input: FormData, existingCategories: readonly string[] = []) {
 const errors: string[] = [];
 const data: Record<string,string|string[]> = {};
 const allowed = new Set<string>([...fields,...documentCategories,...Object.keys(declarations),"industries"]);
 for (const k of input.keys()) if (!allowed.has(k)) errors.push("Unexpected application field");
 for (const field of fields) {
   const values = input.getAll(field);
   if (values.length > 1) { errors.push(field+": duplicate"); continue; }
   const value = values[0];
   if (value === undefined) continue;
   if (typeof value !== "string" || value.length > 10000) { errors.push(field+": invalid"); continue; }
   data[field] = value.trim();
 }
 for (const field of ["firstName","lastName","email","phone","declarationName","declarationDate"]) if (!data[field]) errors.push(field+": required");
 if (typeof data.email === "string" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) errors.push("Invalid email");
 if (typeof data.phone === "string" && !/^\+?[0-9 ()-]{7,25}$/.test(data.phone)) errors.push("Invalid phone");
 for (const field of ["dob","declarationDate"]) {
   const value = data[field];
   if (typeof value === "string" && value) {
     const date = new Date(value+"T00:00:00Z");
     if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==value || value > new Date().toISOString().slice(0,10)) errors.push(field+": invalid date");
   }
 }
 for (const field of Object.keys(declarations)) {
   const values = input.getAll(field);
   if (values.length !== 1 || values[0] !== "true") errors.push(field+": explicit acceptance required");
 }
 const industries = input.getAll("industries");
 if (industries.length > 40 || industries.some(v=>typeof v!=="string" || v.length>200)) errors.push("Invalid industries");
 else data.industries = industries as string[];
 const documents: {category:string,file:File}[] = [];
 let total = 0;
 for (const category of documentCategories) {
   const values = input.getAll(category);
   if (!values.length) {if(category==="cv"&&!existingCategories.includes("cv"))errors.push("CV: required");continue;}
   const file = values[0];
   if (values.length !== 1 || typeof file === "string" || !file.size || file.size > 10*1024*1024) { errors.push(category+": invalid upload"); continue; }
   total += file.size;
   documents.push({category,file});
 }
 if (total > 60*1024*1024) errors.push("Total upload limit exceeded");
 return errors.length ? {ok:false as const,errors} : {ok:true as const,data,documents,acceptanceText:declarations};
}
