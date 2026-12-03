import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { backendUrl } from '../App';
import ActSubmissionVideos from '../components/ActSubmissionVideos';

export default function ActVideoResubmission() {
  const [params] = useSearchParams();
  const token = params.get('request') || '';
  const [actName, setActName] = useState('');
  const [links, setLinks] = useState(['']);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [received, setReceived] = useState(false);
  const [activeVideoKey, setActiveVideoKey] = useState('');
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setUnavailable(''); setError(''); setReceived(false);
    const load = async () => {
      try {
        if (!/^[a-f0-9]{64}$/.test(token)) throw new Error('This resubmission link is invalid or incomplete. Please open the link in your email.');
        const response = await axios.get(`${backendUrl}/api/act-pre-submissions/video-revision/${token}`, { headers: { 'Cache-Control': 'no-cache' } });
        if (!response.data?.success) throw new Error(response.data?.message || 'This request is no longer available.');
        if (!cancelled) { setActName(response.data.actName || 'Your act'); setLinks(response.data.videoLinks?.length ? response.data.videoLinks : ['']); }
      } catch (e) { if (!cancelled) setUnavailable(e.response?.data?.message || e.message || 'This request could not be loaded.'); }
      finally { if (!cancelled) setLoading(false); }
    };
    load();
    return () => { cancelled = true; };
  }, [token]);
  const update = (index, value) => { setLinks(current => current.map((link, i) => i === index ? value : link)); setError(''); setActiveVideoKey(''); };
  const submit = async event => {
    event.preventDefault(); if (sending || received) return;
    const values = links.map(link => link.trim()).filter(Boolean);
    if (!values.length) { setError('Please add at least one working video link.'); return; }
    setSending(true); setError('');
    try {
      const response = await axios.post(`${backendUrl}/api/act-pre-submissions/video-revision/${token}`, { videoLinks: values });
      if (!response.data?.success) throw new Error(response.data?.message || 'Your links could not be saved.');
      setReceived(true); setActiveVideoKey('');
    } catch (e) { setError(e.response?.data?.message || e.message || 'Your links could not be saved. Please try again.'); }
    finally { setSending(false); }
  };
  return <main className="min-h-screen bg-slate-50 px-4 py-8 sm:py-12"><div className="mx-auto max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
    <header className="bg-slate-950 px-6 py-6 text-white"><p className="text-xs font-semibold tracking-widest text-[#ff8585]">THE SUPREME COLLECTIVE</p><h1 className="mt-3 text-2xl font-semibold">Update your act’s video links</h1></header>
    <div className="p-6 sm:p-8">{loading ? <p role="status">Loading your submission…</p> : unavailable ? <div role="alert"><p className="text-slate-700">{unavailable}</p><p className="mt-4 text-sm text-slate-600">Reply to the email we sent you, or contact <a className="text-blue-700 underline" href="mailto:hello@thesupremecollective.co.uk">hello@thesupremecollective.co.uk</a> for help.</p></div>
      : received ? <section role="status"><h2 className="text-xl font-semibold text-green-800">Thank you — your new video links have been received.</h2><p className="mt-3 leading-7 text-slate-600">We’ll review the updated videos for {actName} and be in touch. Your existing submission is still open for consideration.</p></section>
      : <form onSubmit={submit} className="space-y-5"><div><h2 className="text-xl font-semibold text-slate-900">{actName}</h2><p className="mt-2 text-sm leading-6 text-slate-600">Replace or remove the link that was not working. You can send up to three videos. Please check they play without signing in or requesting permission — public or unlisted YouTube or Vimeo links work well.</p></div>
        {links.map((link, index) => <div key={index}><label htmlFor={`replacement-video-${index}`} className="block text-sm font-semibold text-slate-700">Video {index + 1}</label><div className="mt-2 flex gap-2"><input id={`replacement-video-${index}`} type="url" value={link} required={index === 0} disabled={sending} onChange={event => update(index, event.target.value)} placeholder="https://www.youtube.com/watch?v=…" className="min-w-0 flex-1 rounded-lg border border-slate-300 p-3 text-sm" />{links.length > 1 && <button type="button" disabled={sending} onClick={() => { setLinks(current => current.filter((_, i) => i !== index)); setActiveVideoKey(''); }} className="rounded-lg border px-3 text-sm text-slate-600">Remove</button>}</div></div>)}
        {links.length < 3 && <button type="button" disabled={sending} onClick={() => setLinks(current => [...current, ''])} className="text-sm font-semibold text-blue-700 underline">Add another video</button>}
        {links.some(link => link.trim()) && <section><h3 className="mb-3 text-sm font-semibold text-slate-700">Check your videos</h3><ActSubmissionVideos act={{actName, videoLinks: links}} scope="replacement-preview" activeVideoKey={activeVideoKey} onPlay={setActiveVideoKey} /></section>}
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <button type="submit" disabled={sending} className="w-full rounded-lg bg-slate-900 px-4 py-3 font-semibold text-white disabled:opacity-40">{sending ? 'Sending…' : 'Send replacement video links'}</button><p className="text-xs text-slate-500">These links update your existing pre-submission. You do not need to create a new one.</p>
      </form>}</div>
  </div></main>;
}
