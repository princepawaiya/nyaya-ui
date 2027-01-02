import type { Database } from "./application-persistence";
import {allocateDisplayReference} from "./application-display-reference";
import {v41FixtureEnabled,queueSyntheticAcknowledgement} from "./v41-applicant-mail";

export interface MysqlConnection {
 beginTransaction(): Promise<void>;
 commit(): Promise<void>;
 rollback(): Promise<void>;
 release(): void;
 query(sql:string, params?:unknown[]):Promise<unknown>;
}
export interface MysqlPool {
 getConnection():Promise<MysqlConnection>;
}
// Only for trusted, internal persistence SQL; never accept SQL from a request.
export function mysqlDatabase(pool:MysqlPool):Database {
 return {
  async transaction<T>(work:Parameters<Database["transaction"]>[0]):Promise<T> {
   const connection=await pool.getConnection();
   try {
    await connection.query("SET time_zone = '+00:00'");
    await connection.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await connection.beginTransaction();
    const result=await work({
     ...(v41FixtureEnabled()?{queueAcknowledgement:(input:Parameters<typeof queueSyntheticAcknowledgement>[1])=>queueSyntheticAcknowledgement(connection,input)}:{}),
     async nextDisplayReference(applicationId,fullName) {
      const [tables]=await connection.query(
       "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('application_name_sequences','application_display_references','invitation_display_references','global_display_reference_registry')"
      ) as [Array<{n:number|string}>,unknown];

      const count=Number(tables[0]?.n);

      if(count===0)return null;
      if(count!==4)throw Error("Incomplete display reference migration");

      return allocateDisplayReference(
       connection,applicationId,fullName
      );
     },

     async nextReferenceSerial(year) {
      // Keep old numbering until the migration is installed; once installed, errors fail closed.
      const [tables]=await connection.query("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='application_reference_sequences'") as [Array<{n:number|string}>,unknown];
      if(Number(tables[0]?.n)!==1)return 0;
      await connection.query("INSERT INTO application_reference_sequences(reference_year,last_serial) VALUES (?,0) ON DUPLICATE KEY UPDATE last_serial=last_serial",[year]);
      await connection.query("UPDATE application_reference_sequences SET last_serial=last_serial+1 WHERE reference_year=?",[year]);
      const [rows]=await connection.query("SELECT last_serial FROM application_reference_sequences WHERE reference_year=? FOR UPDATE",[year]) as [Array<{last_serial:number|string}>,unknown];
      const n=Number(rows[0]?.last_serial);if(!Number.isSafeInteger(n)||n<1||n>999999999999)throw Error("Reference sequence exhausted");
      return n;
     },
     async query(sql,params) {
      const ordered:unknown[]=[];
      const translated=sql.replace(/\$(\d+)(?:::jsonb)?/g,(_,n:string)=>{
       const index=Number(n)-1;
       if(index<0 || index>=params.length) throw new Error("Invalid SQL parameter");
       const value=params[index];
       ordered.push(typeof value==="string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ? value.slice(0,-1).replace("T"," ") : value);
       return "?";
      });
      return connection.query(translated,ordered);
     }
    });
    await connection.commit();
    return result as T;
   } catch(error) {
    try { await connection.rollback(); } catch { /* preserve original error */ }
    throw error;
   } finally { connection.release(); }
  }
 };
}
