import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { backendUrl } from '../App';
import { safeMediaUrl } from '../utils/actSubmissionVideos.js';

export default function ActSubmissionNotes({musicianId}){
  const [imports,setImports]=useState([]);
  useEffect(()=>{
    if(!musicianId)return;let cancelled=false;const token=localStorage.getItem('authToken')||localStorage.getItem('token')||'';
    axios.get(`${backendUrl}/api/act-pre-submissions/musician-material/${musicianId}`,{headers:token?{Authorization:`Bearer ${token}`,token}:{},withCredentials:true})
      .then(response=>{if(!cancelled&&response.data?.success)setImports(response.data.imports||[]);}).catch(()=>{});
    return()=>{cancelled=true;};
  },[musicianId]);
  if(!imports.length)return null;
  return <section className="mb-8 rounded-2xl border border-gray-200 bg-white p-6"><h2 className="mb-2 text-lg font-semibold text-gray-900">Act submission details</h2><p className="mb-4 text-sm text-gray-600">Private review material copied from act pre-submissions. Existing profile information is preserved.</p><div className="space-y-4">{[...imports].reverse().map((item,index)=><article key={`${item.submissionId}-${item.sourceHash||index}`} className="rounded-xl border border-gray-200 p-4"><h3 className="font-semibold text-gray-900">{item.actName}</h3><p className="mt-1 text-xs text-gray-500">Submitted by {item.submittedBy||'musician'}{item.submittedEmail?` · ${item.submittedEmail}`:''}{item.importedAt?` · Saved ${new Date(item.importedAt).toLocaleDateString('en-GB')}`:''}</p>{item.bandLeaderName&&<p className="mt-1 text-xs text-gray-500">Band leader / manager: {item.bandLeaderName}{item.bandLeaderEmail?` · ${item.bandLeaderEmail}`:''}</p>}<p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-gray-700">{item.notes||'No additional notes supplied.'}</p><ul className="mt-3 space-y-1">{(item.videoLinks||[]).map((url,i)=><li key={i} className="break-all text-sm">{safeMediaUrl(url)?<a href={safeMediaUrl(url)} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">Original submitted video {i+1}</a>:<span className="text-amber-800">Video {i+1}: invalid link retained for review</span>}</li>)}</ul></article>)}</div></section>;
}
