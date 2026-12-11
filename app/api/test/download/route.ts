import {NextResponse} from "next/server";
export async function GET(){
 return NextResponse.json({success:false,message:"Certificates are issued through authorised institutional administration."},{status:410,headers:{"Cache-Control":"no-store"}});
}
