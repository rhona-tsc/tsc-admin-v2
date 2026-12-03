import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
const API = (import.meta.env.VITE_ADMIN_API_BASE || `${import.meta.env.VITE_BACKEND_URL || ''}/api`).replace(/\/$/, '');
export default function BandPaymentTerms() {
  const { id } = useParams(); const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const request = async decision => {
    const token = localStorage.getItem('token') || localStorage.getItem('authToken') || sessionStorage.getItem('token') || '';
    const response = await fetch(`${API}/band-payment-terms/${encodeURIComponent(id)}${decision ? '/decision' : ''}`, { method: decision ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, token, 'Content-Type': 'application/json' }, ...(decision ? { body: JSON.stringify({ decision }) } : {}) });
    const body = await response.json(); if (!response.ok) throw new Error(body.message || 'Could not load this request'); return body;
  };
  useEffect(() => { let live = true; request().then(body => { if (live) setData(body); }).catch(err => { if (live) setError(err.message); }); return () => { live = false; }; }, [id]);
  const decide = async decision => { setBusy(true); setError(''); try { setData(await request(decision)); } catch (err) { setError(err.message); } finally { setBusy(false); } };
  return <main className="mx-auto w-full max-w-2xl rounded-xl border bg-white p-6"><h1 className="text-2xl font-semibold">{data?.kind === 'musician_payment_terms' ? 'Musician payment terms' : 'Client payment proposal'}</h1>
    {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}{!data && !error && <p className="mt-4">Loading your request…</p>}
    {data && <><p className="mt-3">Booking <b>{data.bookingRef}</b> · gig {data.eventDate}</p>{data.kind !== 'musician_payment_terms' && <dl className="my-4 grid grid-cols-2 gap-3 rounded bg-gray-50 p-4"><dt>Original client payment date</dt><dd>{data.originalDueDate}</dd><dt>Proposed client payment date</dt><dd>{data.proposedPaymentDate}</dd></dl>}<h2 className="font-semibold">{data.kind === 'musician_payment_terms' ? 'Proposed Monday payment terms' : 'Client’s proposal'}</h2><p className="my-3 whitespace-pre-wrap rounded border p-4">{data.clientMessage}</p><p className="text-sm">Every confirmed band member must agree before TSC can accept this proposal on the band’s behalf. Silence does not count as agreement. Your agreed fee amount is unchanged. Different existing musician payment terms change only where you expressly agree.</p>
      <p className="mt-4 font-semibold">Your response: {data.ownDecision === 'accept' ? 'Accepted' : data.ownDecision === 'decline' ? 'Declined' : 'Awaiting your decision'}</p>
      {data.decision.state === 'pending' && data.ownDecision === 'pending' ? <div className="mt-4 flex gap-3"><button disabled={busy} onClick={() => decide('accept')} className="rounded bg-green-700 px-4 py-3 text-white disabled:opacity-50">I agree to this proposal</button><button disabled={busy} onClick={() => decide('decline')} className="rounded border border-red-500 px-4 py-3 text-red-800 disabled:opacity-50">I cannot agree</button></div> : <p className="mt-3 text-sm">{['unanimous', 'agreed'].includes(data.decision.state) ? data.kind === 'musician_payment_terms' ? 'The confirmed contractor musicians have agreed these payment terms for this booking. PAYE earnings remain separate.' : 'Every band member has agreed. TSC can now respond to the client.' : data.decision.state === 'declined' ? 'The proposal has not received unanimous approval. TSC will follow up with the client.' : data.decision.state === 'pending' ? 'Your response is recorded. TSC is waiting for the remaining band members.' : 'This proposal is closed or the booking has changed. Please contact TSC with any questions.'}</p>}
    </>}
  </main>;
}
