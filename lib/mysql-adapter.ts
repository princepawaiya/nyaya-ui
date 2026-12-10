import type { Database } from "./application-persistence";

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
    await connection.beginTransaction();
    const result=await work({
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
