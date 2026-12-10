import { readFile, realpath } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
export async function approvedPolicies(){
 const root=await realpath(process.env.SAMANJASYA_PRIVATE_STORAGE ?? "");
 async function load(kind:"RULES"|"PRIVACY"){
  const version=process.env["SAMANJASYA_"+kind+"_VERSION"] ?? "";
  const hash=process.env["SAMANJASYA_"+kind+"_SHA256"] ?? "";
  if(!/^[a-zA-Z0-9._-]{1,80}$/.test(version)||! /^[a-f0-9]{64}$/.test(hash)) throw new Error("Approved policy configuration missing");
  const file=await realpath(path.join(root,"policies",kind.toLowerCase()+"-"+hash+".pdf"));
  if(!file.startsWith(root+path.sep)) throw new Error("Invalid policy path");
  const bytes=await readFile(file);
  if(createHash("sha256").update(bytes).digest("hex")!==hash) throw new Error("Policy integrity failure");
  return {version,bytes};
 }
 const [rules,privacy]=await Promise.all([load("RULES"),load("PRIVACY")]);
 return {rules,privacy};
}
