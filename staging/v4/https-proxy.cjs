/* Bind inside the isolated container namespace; Docker publishes loopback only. */
const {createServer}=require("node:https"),{request}=require("node:http"),{readFileSync}=require("node:fs");
if(process.env.SAMANJASYA_PROTECTED_FIXTURE!=="true"||process.env.DB_NAME!=="sam_ci_invitation"||process.env.DB_HOST!=="127.0.0.1"||process.env.DB_PORT!=="33078"||process.env.SAMANJASYA_INVITATION_ORIGIN!=="https://127.0.0.1:3443")throw Error("Synthetic lab only");
const server=createServer({key:readFileSync("/tmp/sam-v4-lab/key.pem"),cert:readFileSync("/tmp/sam-v4-lab/cert.pem")},(req,res)=>{
 if(req.headers.host!=="127.0.0.1:3443"||!req.url?.startsWith("/")||req.url.startsWith("//")){res.writeHead(421);res.end();return;}
 const headers={...req.headers,host:"127.0.0.1:3443","x-forwarded-host":"127.0.0.1:3443","x-forwarded-proto":"https"};
 delete headers.forwarded;delete headers["x-forwarded-for"];
 const upstream=request({hostname:"127.0.0.1",port:3001,path:req.url,method:req.method,headers},r=>{res.writeHead(r.statusCode||502,r.headers);r.pipe(res);});
 upstream.on("error",()=>{if(!res.headersSent)res.writeHead(502);res.end();});req.pipe(upstream);
});
server.listen(3443,"0.0.0.0",()=>console.log("Protected synthetic lab is ready; use local HTTPS or SSH tunnel only."));
