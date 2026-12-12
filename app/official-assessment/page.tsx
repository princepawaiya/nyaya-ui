import OfficialExam from "./exam";
export const dynamic="force-dynamic";
export default function Page(){
 return <main className="min-h-screen bg-[#faf7ef] text-[#102b40] p-6 md:p-10"><div className="max-w-4xl mx-auto"><a href="/" className="underline">Return to empanelment portal</a><h1 className="text-2xl font-bold my-5">Official Empanelment Assessment</h1>{process.env.SAMANJASYA_OFFICIAL_ASSESSMENT_ENABLED==="true"&&process.env.SAMANJASYA_APPLICANT_TRACKING_ENABLED==="true"&&process.env.SAMANJASYA_REVIEW_RECORDING_ENABLED==="true"?<OfficialExam/>:<p>Official assessment is currently unavailable. Contact the institution for further information.</p>}</div></main>;
}
