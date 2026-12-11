"use client";
import {useState} from "react";
export default function DocumentViewer({reference,documentId,category,mediaType}:{reference:string;documentId:string;category:string;mediaType:string}){
 const [open,setOpen]=useState(false);
 const url="/api/admin/documents/"+encodeURIComponent(reference)+"/"+encodeURIComponent(documentId);
 const title="View "+category.replace(/_/g," ");
 return <div className="my-3">
 <button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)} className="cursor-pointer rounded bg-[#102b40] text-white px-4 py-2">{open?"Close document":"View document"}</button>
 {open&&<div className="mt-3 border rounded-lg overflow-hidden bg-gray-50"><div className="flex items-center justify-between gap-3 p-3 border-b"><span className="font-semibold">{title}</span><a href={url} target="_blank" rel="noopener noreferrer" className="underline text-sm">Open in separate tab</a></div>{mediaType==="application/pdf"?<iframe src={url} title={title} className="w-full h-[70vh] min-h-[400px]" referrerPolicy="no-referrer"/>:mediaType==="image/jpeg"||mediaType==="image/png"?<img src={url} alt={title} className="max-w-full max-h-[75vh] object-contain mx-auto" referrerPolicy="no-referrer"/>:<p className="p-4">Preview unavailable.</p>}<p className="text-xs p-3 text-gray-600">If your browser cannot display the preview, use Open in separate tab. Viewing is logged; browser controls may permit saving a copy.</p></div>}
 </div>;
}
