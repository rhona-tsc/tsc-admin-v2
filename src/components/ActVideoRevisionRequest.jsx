import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { backendUrl } from '../App';

const defaultNote = 'We couldn’t open one or more of the video links in your pre-submission.';
const headers = () => {
  const token = localStorage.getItem('authToken') || localStorage.getItem('token') || '';
  return token ? { Authorization: `Bearer ${token}`, token } : {};
};

export default function ActVideoRevisionRequest({ act, onClose, onSent }) {
  const [note, setNote] = useState(defaultNote);
  const [preview, setPreview] = useState(null);
  const [previewedNote, setPreviewedNote] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const requestId = useRef(crypto.randomUUID());
  const dialog = useRef(null);
  const requestSequence = useRef(0);
  const noteRef = useRef(defaultNote);
  noteRef.current = note;
  const prepare = useCallback(async (value = noteRef.current) => {
    const sequence = ++requestSequence.current;
    setBusy('preview'); setError('');
    try {
      const response = await axios.post(`${backendUrl}/api/act-pre-submissions/video-revision-preview/${act._id}`, { note: value }, { headers: headers(), withCredentials: true });
      if (!response.data?.success) throw new Error(response.data?.message || 'The email preview could not be prepared.');
      if (sequence !== requestSequence.current) return;
      setPreview(response.data); setPreviewedNote(value);
    } catch (e) {
      if (sequence === requestSequence.current) setError(e.response?.data?.message || e.message || 'The email preview could not be prepared.');
    } finally { if (sequence === requestSequence.current) setBusy(''); }
  }, [act._id]);
  useEffect(() => {
    prepare(defaultNote);
    const previousFocus = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.querySelector('button')?.focus();
    return () => { requestSequence.current += 1; document.body.style.overflow = overflow; previousFocus?.isConnected && previousFocus.focus(); };
  }, [prepare]);

  const send = async () => {
    if (!preview || note !== previewedNote || busy) return;
    setBusy('send'); setError('');
    try {
      const response = await axios.post(`${backendUrl}/api/act-pre-submissions/request-video-revision/${act._id}`, {
        note, requestId: requestId.current, expectedRecipient: preview.to,
      }, { headers: headers(), withCredentials: true });
      if (!response.data?.success) throw new Error(response.data?.message || 'The email could not be sent.');
      onSent(act._id, response.data.videoRevision);
    } catch (e) { setError(e.response?.data?.message || e.message || 'The email could not be sent.'); setBusy(''); }
  };
  const close = () => { if (busy !== 'send') onClose(); };
  const keyDown = event => {
    if (event.key === 'Escape') { event.stopPropagation(); close(); }
    if (event.key !== 'Tab') return;
    const controls = [...dialog.current.querySelectorAll('button:not([disabled]),textarea:not([disabled])')];
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  };
  return <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-3 sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) close(); }} onKeyDown={keyDown}>
    <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby="video-request-title" className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
      <header className="flex items-center justify-between gap-3 border-b px-5 py-4"><div><h2 id="video-request-title" className="font-semibold text-slate-900">Request a new video link</h2><p className="mt-1 text-sm text-slate-500">{act.actName} · email preview</p></div><button type="button" disabled={busy === 'send'} onClick={close} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40">Close</button></header>
      <div className="space-y-4 overflow-y-auto p-5">
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">The act’s submission stays open. They can send replacement links through a private link in this email, and the updated videos return here for review.</p>
        <label className="block text-sm font-semibold text-slate-700">What is wrong with the link?<textarea value={note} maxLength={1000} disabled={busy === 'send'} onChange={event => { setNote(event.target.value); setError(''); }} rows={3} className="mt-2 w-full rounded-lg border border-slate-300 p-3 text-sm font-normal" /></label>
        <button type="button" onClick={() => prepare()} disabled={Boolean(busy) || !note.trim()} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-40">{busy === 'preview' ? 'Preparing preview…' : 'Update email preview'}</button>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {preview && <section className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm"><p className="break-all"><span className="font-semibold">To:</span> {preview.to}</p><p className="mt-2"><span className="font-semibold">Subject:</span> {preview.subject}</p><p className="mt-4 whitespace-pre-wrap leading-6 text-slate-700">{preview.text}</p></section>}
        {preview && note !== previewedNote && <p className="text-sm text-amber-800">Update the preview to include your latest explanation before sending.</p>}
      </div>
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t px-5 py-4"><p className="text-xs text-slate-500">Only sends when you click “Send email”.</p><button type="button" disabled={!preview || !note.trim() || note !== previewedNote || Boolean(busy)} onClick={send} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{busy === 'send' ? 'Sending…' : 'Send email'}</button></footer>
    </section>
  </div>;
}
