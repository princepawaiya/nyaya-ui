import {notFound} from "next/navigation";
import {communicationEnabled} from "@/lib/communication-isolation";
import RecoveryWorkspace from "./workspace";
export const dynamic="force-dynamic";
export const metadata={title:"Private access recovery",referrer:"no-referrer" as const,robots:{index:false,follow:false}};
export default function Page(){if(!communicationEnabled()||process.env.SAMANJASYA_APPLICANT_TRACKING_ENABLED!=="true")notFound();return <RecoveryWorkspace/>;}
