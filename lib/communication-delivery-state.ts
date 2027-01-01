import "server-only";
import type {PoolConnection,RowDataPacket} from "mysql2/promise";
import {invitationIsolatedDb} from "./invitation-isolation";
export async function deliverySchema(c:PoolConnection){
 if(!invitationIsolatedDb())return false;
 const [r]=await c.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='application_communication_deliveries'");
 return Number(r[0]?.n)===1;
}
export async function deliveryClaim(c:PoolConnection,id:string){
 if(!await deliverySchema(c))return null;
 const [r]=await c.execute<RowDataPacket[]>("SELECT state FROM application_communication_deliveries WHERE communication_id=?",[id]);return (r[0]?.state as string|undefined)??null;
}
