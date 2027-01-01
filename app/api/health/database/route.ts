import {maintenanceRoute} from "../../../../lib/maintenance-route";
import { NextResponse } from "next/server";
import { getPool } from "../../../../lib/mysql-pool";
import type { RowDataPacket } from "mysql2";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const expected=["applications","application_documents","application_acceptances","application_audit","admin_accounts","admin_roles","admin_mfa_credentials","admin_sessions","admin_security_events"];
async function maintenanceOriginalGET(){
 const headers={"Cache-Control":"no-store"};
 try {
  const [rows]=await getPool().query<RowDataPacket[]>({sql:"SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ("+expected.map(()=>"?").join(",")+")",timeout:5000},expected);
  const found=new Set(rows.map(row=>row.name));
  const ready=expected.every(name=>found.has(name));
  if(!ready) console.warn("Database readiness: expected tables missing");
  return NextResponse.json({database:ready?"ready":"unavailable"},{status:ready?200:503,headers});
 } catch (error) {
  const code=typeof error==="object" && error!==null && "code" in error ? String(error.code) : "CONFIG_OR_UNKNOWN";
  console.error("Database readiness failure:", /^[A-Z0-9_]{1,80}$/.test(code)?code:"UNKNOWN");
  return NextResponse.json({database:"unavailable"},{status:503,headers});
 }
}

export const GET=maintenanceRoute(maintenanceOriginalGET);
