import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { backendUrl } from '../App';

const headers = () => { const token=localStorage.getItem('authToken')||localStorage.getItem('token')||'';return token?{Authorization:`Bearer ${token}`,token}:{}; };
export default function ActMusicianTransfer({act,onClose,onSaved}) {
  const [plan,setPlan]=useState(null),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[confirmed,setConfirmed]=useState(false);
  const dialog=useRef(null);
  useEffect(()=>{
    let cancelled=false;
    axios.post(`${backendUrl}/api/act-pre-submissions/musician-transfer-preview/${act._id}`,{},{headers:headers(),withCredentials:true})
      .then(response=>{if(!response.data?.success)throw new Error(response.data?.message||'The profile could not be checked.');if(!cancelled)setPlan(response.data.plan);})
      .catch(e=>{if(!cancelled)setError(e.response?.data?.message||e.message||'The profile could not be checked.');})
      .finally(()=>{if(!cancelled)setLoading(false);});
    const previous=document.activeElement,overflow=document.body.style.overflow;document.body.style.overflow='hidden';dialog.current?.querySelector('button')?.focus();
    return()=>{cancelled=true;document.body.style.overflow=overflow;previous?.isConnected&&previous.focus();};
  },[act._id]);
  const save=async()=>{
    if(!plan||saving||(plan.confirmationRequired&&!confirmed))return;setSaving(true);setError('');
    try{const response=await axios.post(`${backendUrl}/api/act-pre-submissions/musician-transfer/${act._id}`,{expectedMusicianId:plan.musicianId,expectedFingerprint:plan.fingerprint,performerConfirmed:confirmed},{headers:headers(),withCredentials:true});if(!response.data?.success)throw new Error(response.data?.message||'The details could not be saved.');onSaved(act._id,response.data);}
    catch(e){setError(e.response?.data?.message||e.message||'The details could not be saved.');setSaving(false);}
  };
  const close=()=>{if(!saving)onClose();};
  const keyDown=event=>{
    if(event.key==='Escape'){event.stopPropagation();close();}
    if(event.key!=='Tab')return;
    const controls=[...dialog.current.querySelectorAll('button:not([disabled]),a[href],input:not([disabled])')],first=controls[0],last=controls.at(-1);
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
  };
  return <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-3 sm:p-6" onKeyDown={keyDown} onMouseDown={event=>{if(event.target===event.currentTarget)close();}}>
    <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby="musician-transfer-title" className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
      <header className="flex items-center justify-between gap-3 border-b px-5 py-4"><div><h2 id="musician-transfer-title" className="font-semibold text-slate-900">Check &amp; transfer to musician profile</h2><p className="mt-1 text-sm text-slate-500">{act.actName}</p></div><button type="button" onClick={close} disabled={saving} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40">Close</button></header>
      <div className="space-y-4 overflow-y-auto p-5">
        {loading&&<p role="status" className="text-sm text-slate-600">Checking the linked musician profile and existing videos…</p>}
        {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {plan&&<><div className="rounded-lg border border-sky-200 bg-sky-50 p-4"><p className="text-xs font-semibold text-sky-800">EXISTING MUSICIAN PROFILE</p><p className="mt-2 font-semibold text-slate-900">{plan.name}</p><p className="mt-1 break-all text-sm text-slate-600">{plan.email}</p><Link to={`/musician/${plan.musicianSlug}?review=1`} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm font-semibold text-blue-700 underline">Open musician profile (new tab)</Link></div>
          <section><h3 className="mb-2 text-sm font-semibold text-slate-800">Submitted videos</h3><ul className="divide-y rounded-lg border border-slate-200">{plan.videos.map((video,index)=><li key={index} className="flex justify-between gap-3 p-3 text-sm"><span>{video.label}</span><span className={video.state==='present'?'font-semibold text-green-800':video.state==='invalid'?'text-amber-800':'font-semibold text-blue-700'}>{video.state==='present'?'Already on profile':video.state==='add'?'Will be added':'Invalid link — saved in submission notes'}</span></li>)}</ul>{!plan.videos.length&&<p className="mt-2 text-sm text-slate-500">No video links were supplied.</p>}</section>
          <p className="text-sm leading-6 text-slate-600">{plan.biographyAction==='copy'?'The profile has no biography, so the submitted biography will be copied.':plan.biographyAction==='keep'?'The existing biography will be kept.':'Any short act notes will be kept with the submission details rather than replacing the biography.'} All original submission details are saved in the private “Act submission details” section of the musician’s review page.</p>
          {plan.confirmationRequired&&<label className="flex items-start gap-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)} className="mt-1"/><span>This submission lists a different band leader or manager. I have checked that this is the performer’s musician profile.</span></label>}
          <p className="rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-600">This saves material for musician-profile review. The act application stays as it is, so you can reject it separately after the transfer.</p>
        </>}
      </div>
      <footer className="flex justify-end border-t px-5 py-4"><button type="button" disabled={loading||saving||!plan||(plan.confirmationRequired&&!confirmed)} onClick={save} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{saving?'Saving…':'Save missing details & mark checked'}</button></footer>
    </section>
  </div>;
}
