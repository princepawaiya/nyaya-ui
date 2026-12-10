import type { Database, Transaction } from "./application-persistence";

// Structural interfaces allow a pg Pool to be injected without changing the preview build.
export interface PostgresPool {
 connect(): Promise<{
  query(sql:string, params?:unknown[]):Promise<unknown>;
  release(destroy?:boolean):void;
 }>;
}
export function postgresDatabase(pool:PostgresPool):Database {
 return {
  async transaction<T>(work:(tx:Transaction)=>Promise<T>):Promise<T> {
   const client = await pool.connect();
   let discard = false;
   try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout = '15s'");
    const result = await work({query:(sql,params)=>client.query(sql,params)});
    await client.query("COMMIT");
    return result;
   } catch (error) {
    try { await client.query("ROLLBACK"); } catch { discard = true; }
    throw error;
   } finally { client.release(discard); }
  }
 };
}
