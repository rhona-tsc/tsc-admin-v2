import React, { useState } from 'react';
const API = (import.meta.env.VITE_ADMIN_API_BASE || `${import.meta.env.VITE_BACKEND_URL || ''}/api`).replace(/\/$/, '');
const labels = { pending: 'Waiting for every band member', unanimous: 'Unanimous agreement', declined: 'Declined — acceptance blocked', changed: 'Booking or band changed — new consent required', paid: 'Balance paid', cancelled: 'Booking cancelled', superseded: 'Replaced by a newer proposal' };
const request = async (path, options = {}) => {
  const token = localStorage.getItem('token') || localStorage.getItem('authToken') || sessionStorage.getItem('token') || '';
  const response = await fetch(`${API}/finance/musician-payments${path}`, { ...options, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, token } });
  const body = await response.json(); if (!response.ok) throw new Error(body.message || 'Request failed'); return body;
};
export default function PaymentTermsManagement({ data, onChanged }) {
  const [bookingId, setBooking] = useState(''), [paymentDate, setDate] = useState(''), [message, setMessage] = useState('');
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [result, setResult] = useState(''), [drafts, setDrafts] = useState({});
  const action = async (key, run) => { setBusy(key); setError(''); setResult(''); try { await run(); } catch (err) { setError(err.message); } finally { setBusy(''); } };
  return <section className="mb-6 rounded-xl border bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Client payment proposals — unanimous band consent</h2><button type="button" disabled={Boolean(busy)} onClick={onChanged} className="rounded border px-3 py-2 text-sm disabled:opacity-50">Refresh band responses</button></div>
    <p className="mt-2 text-sm">Every confirmed band member must accept the exact proposal before an acceptance reply is available. No response stays pending. One refusal blocks acceptance and prepares a polite request to follow the contract. A band or booking change requires fresh consent.</p>
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}{result && <p role="status" className="mt-3 text-sm text-green-800">{result}</p>}
    <form className="my-4 grid gap-3 rounded-lg bg-gray-50 p-3" onSubmit={event => { event.preventDefault(); action('create', async () => { await request('/proposals', { method: 'POST', body: JSON.stringify({ bookingId, proposedPaymentDate: paymentDate, clientMessage: message }) }); onChanged(); }); }}>
      <label className="text-sm">Booking<select required value={bookingId} onChange={event => setBooking(event.target.value)} className="mt-1 block w-full rounded border bg-white p-2"><option value="">Choose a booking in this month</option>{(data.bookings || []).map(booking => <option key={booking._id} value={booking._id}>{booking.bookingRef} · {booking.eventDate} · invoice due {booking.invoiceDueDate || 'missing'}</option>)}</select></label>
      <label className="text-sm">Client’s proposed payment date<input required type="date" value={paymentDate} onChange={event => setDate(event.target.value)} className="ml-3 rounded border p-2" /></label>
      <label className="text-sm">Client’s exact proposal<textarea required maxLength={2000} rows={3} value={message} onChange={event => setMessage(event.target.value)} className="mt-1 w-full rounded border p-2" placeholder="Paste the client’s request, including any conditions the band needs to consider." /></label>
      <button disabled={Boolean(busy)} className="justify-self-start rounded bg-black px-4 py-2 text-sm text-white disabled:opacity-50">{busy === 'create' ? 'Creating…' : 'Create consent request'}</button><p className="text-xs text-gray-500">Review the recipients below before sending decision links. Creating a request sends no email.</p>
    </form>
    {!(data.proposals || []).length && <p className="text-sm text-gray-500">No payment-extension requests for this month.</p>}
    {(data.proposals || []).map(proposal => <article key={proposal._id} className="mt-4 rounded-lg border p-4">
      <h3 className="font-semibold">{proposal.bookingRef} · proposed payment {proposal.proposedPaymentDate}</h3><p className="mt-1 text-sm font-medium">{labels[proposal.decision.state] || proposal.decision.state}</p><p className="mt-2 whitespace-pre-wrap text-sm">{proposal.clientMessage}</p>
      <ul className="my-3 text-sm">{proposal.participants.map(person => <li key={person.musicianId}>{person.name}: <b>{proposal.votes?.[person.musicianId]?.decision === 'accept' ? 'Accepted' : proposal.votes?.[person.musicianId]?.decision === 'decline' ? 'Declined' : 'Awaiting response'}</b><span className="ml-2 text-xs text-gray-500">Email: {proposal.deliveries?.find(d => d.musicianId === person.musicianId)?.status || 'not requested'}</span></li>)}</ul>
      <div className="flex flex-wrap gap-2">{proposal.decision.state === 'pending' && <button disabled={Boolean(busy)} onClick={() => action(`invite-${proposal._id}`, async () => { await request(`/proposals/${proposal._id}/invite`, { method: 'POST', body: '{}' }); onChanged(); })} className="rounded border px-3 py-2 text-sm disabled:opacity-50">Email band decision links</button>}
      {(proposal.decision.canAccept || proposal.decision.state === 'declined') && <button disabled={Boolean(busy)} onClick={() => action(`draft-${proposal._id}`, async () => { const response = await request(`/proposals/${proposal._id}/client-draft`); setDrafts(previous => ({ ...previous, [proposal._id]: response.draft })); })} className="rounded border px-3 py-2 text-sm disabled:opacity-50">Prepare {proposal.decision.state === 'declined' ? 'client refusal' : 'client acceptance'} reply</button>}</div>
      {drafts[proposal._id] && <div className="mt-3"><label className="text-sm font-medium">Client reply draft<textarea readOnly rows={7} value={drafts[proposal._id]} className="mt-1 w-full rounded border p-3 text-sm" /></label><p className="mt-1 text-xs text-gray-500">Review and send this to the client. If the extension is accepted, update the invoice and contract records to the agreed date.</p></div>}
    </article>)}
  </section>;
}
