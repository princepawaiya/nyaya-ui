import {maintenanceRoute} from "../../../../lib/maintenance-route";
import { NextResponse } from "next/server";
import { realpath, stat, access } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
export const runtime="nodejs";
export const dynamic="force-dynamic";
async function maintenanceOriginalGET(){
 const headers={"Cache-Control":"no-store"};
 try {
  const configured=process.env.SAMANJASYA_PRIVATE_STORAGE;
  if(!configured || !path.isAbsolute(configured)) throw new Error("configuration");
  const dir=await realpath(configured);
  const app=await realpath(process.cwd());
  if(dir===app || dir.startsWith(app+path.sep) || app.startsWith(dir+path.sep)) throw new Error("location");
  const info=await stat(dir);
  if(!info.isDirectory() || (info.mode & 0o777)!==0o700) throw new Error("permissions");
  await access(dir,constants.R_OK|constants.W_OK|constants.X_OK);
  if(!/^[a-f0-9]{64}$/i.test(process.env.SAMANJASYA_STORAGE_KEY ?? "")) throw new Error("encryption configuration");
  return NextResponse.json({storage:"ready"},{headers});
 } catch {
  return NextResponse.json({storage:"unavailable"},{status:503,headers});
 }
}

export const GET=maintenanceRoute(maintenanceOriginalGET);
