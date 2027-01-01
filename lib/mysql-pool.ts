import {assertMaintenanceLease} from "./maintenance-control";
import mysql from "mysql2/promise";
import { mysqlDatabase } from "./mysql-adapter";

let pool: ReturnType<typeof mysql.createPool> | undefined;
export function getPool() {
 assertMaintenanceLease();
 if(pool) return pool;
 const {DB_HOST,DB_PORT,DB_USER,DB_NAME,DB_PASSWORD}=process.env;
 if(!DB_HOST || !DB_USER || !DB_NAME || !DB_PASSWORD) throw new Error("Database configuration unavailable");
 const port=Number(DB_PORT || "3306");
 if(!Number.isInteger(port)||port<1||port>65535) throw new Error("Invalid database port");
 pool=mysql.createPool({host:DB_HOST,port,user:DB_USER,database:DB_NAME,password:DB_PASSWORD,timezone:"Z",connectionLimit:5,queueLimit:20,connectTimeout:5000,multipleStatements:false});
 return pool;
}
export function getDatabase() {
 return mysqlDatabase({
  async getConnection(){
   const c=await getPool().getConnection();
   return {
    beginTransaction:()=>c.beginTransaction(),
    commit:()=>c.commit(),
    rollback:()=>c.rollback(),
    release:()=>c.release(),
    query:(sql,params)=>c.query(sql,params as never)
   };
  }
 });
}
