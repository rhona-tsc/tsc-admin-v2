import React, { useState } from 'react';
const API = (import.meta.env.VITE_ADMIN_API_BASE || `${import.meta.env.VITE_BACKEND_URL || ''}/api`).replace(/\/$/, '');
const money = pence => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(Number(pence || 0) / 100);
export default function TellerooPayments({ data, onChanged }) {
  const setup = data.telleroo;
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [connection, setConnection] = useState(null);
  const [musicianId, setMusician] = useState(''), [recipientId, setRecipient] = useState(''), [verified, setVerified] = useState(false);
  if (!setup) return null;
  const request = async (path, method, body) => {
    const token = localStorage.getItem('token') || localStorage.getItem('authToken') || sessionStorage.getItem('token') || '';
    const response = await fetch(`${API}/finance/musician-payments/telleroo/${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, token }, body: JSON.stringify(body || {}) });
    const result = await response.json(); if (!response.ok) throw new Error(result.message || 'Could not update Telleroo'); return result;
  };
  const action = async run => { setBusy(true); setError(''); try { await run(); } catch (err) { setError(err.message); } finally { setBusy(false); } };
  const people = [...new Map(data.payments.filter(p => p.treatment === 'Contractor' && p.musicianId && p.state !== 'cancelled').map(p => [p.musicianId, p])).values()];
  return <section className="mb-6 rounded-xl border bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Telleroo bank connection</h2><span className="rounded bg-gray-100 px-3 py-1 text-sm font-medium">{setup.mode === 'live' ? 'Live account' : 'Sandbox · no real money'} · {setup.enabled ? 'automatic transfers ON' : 'transfers OFF'}</span></div>
    <p className="mt-2 text-sm">Payments use verified Telleroo recipients. Changed bank details need fresh verification. Requests awaiting approval, funding or processing remain outstanding; uncertain or failed payments are held for checking.</p>
    {setup.issues.length > 0 && <div className="mt-3 rounded bg-amber-50 p-3 text-sm"><b>Setup still required</b><ul className="list-disc pl-5">{setup.issues.map(issue => <li key={issue}>{issue}</li>)}</ul><p className="mt-2">Add credentials in the backend’s secure environment settings. Keep API keys out of this form and chat.</p></div>}
    <div className="mt-3 flex flex-wrap items-center gap-3"><button disabled={busy || !setup.tokenConfigured || !setup.accountConfigured} onClick={() => action(async () => setConnection(await request('check', 'POST')))} className="rounded border px-3 py-2 text-sm disabled:opacity-50">Check Telleroo connection</button><a href="https://www.telleroo.com/api" target="_blank" rel="noreferrer" className="text-sm underline">Telleroo account and API access</a></div>
    {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
    {connection && <p role="status" className="mt-3 text-sm text-green-800">Connected to {connection.account.name} · GBP · {money(connection.account.availablePence)} available. This check sends no payment.</p>}
    <details className="mt-4 rounded border p-3"><summary className="cursor-pointer font-medium">Link a verified musician bank recipient</summary><p className="mt-2 text-sm">First add the musician as a recipient in Telleroo and complete its bank/payee checks. Enter that recipient ID below. The backend checks the account name, sort code and account number against the musician’s current profile before linking it. Ewan’s PAYE account is excluded.</p>
      <form className="mt-3 grid gap-3" onSubmit={event => { event.preventDefault(); action(async () => { await request(`recipients/${encodeURIComponent(musicianId)}`, 'PUT', { recipientId, verified }); onChanged(); }); }}>
        <label className="text-sm">Musician<select required value={musicianId} onChange={event => { setMusician(event.target.value); setVerified(false); }} className="mt-1 block w-full rounded border p-2"><option value="">Choose musician</option>{people.map(person => <option key={person.musicianId} value={person.musicianId}>{person.name}{setup.recipients.some(r => r.musicianId === person.musicianId && r.verifiedAt) ? ' · recipient verified' : ' · verification needed'}</option>)}</select></label>
        <label className="text-sm">Telleroo recipient ID<input required value={recipientId} onChange={event => { setRecipient(event.target.value.trim()); setVerified(false); }} className="mt-1 block w-full rounded border p-2" placeholder="Recipient UUID from Telleroo" /></label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={verified} onChange={event => setVerified(event.target.checked)} />I have checked this musician’s bank details and a full Confirmation of Payee match in Telleroo.</label>
        <button disabled={busy || !setup.configured} className="justify-self-start rounded border px-3 py-2 text-sm disabled:opacity-50">Verify and link recipient</button>
      </form>
    </details>
    {(setup.payments || []).length > 0 && <div className="mt-4 overflow-x-auto"><h3 className="mb-2 font-semibold">Telleroo payment activity</h3><table className="min-w-full text-left text-sm"><thead><tr>{['Booking', 'Musician', 'Amount', 'Status', 'Telleroo reference'].map(title => <th key={title} className="p-2">{title}</th>)}</tr></thead><tbody>{setup.payments.map(record => <tr key={record._id} className="border-t align-top"><td className="p-2">{record.bookingRef}</td><td className="p-2">{record.name}</td><td className="p-2">{money(record.amountPence)}</td><td className="p-2"><b>{record.providerStatus || record.status}</b>{record.reason && <p className="mt-1 max-w-sm text-red-800">{record.reason}</p>}</td><td className="p-2 text-xs">{record.transactionId || 'Outcome needs checking before any replacement payment'}</td></tr>)}</tbody></table><button onClick={onChanged} className="mt-3 rounded border px-3 py-2 text-sm">Refresh payment activity</button></div>}
  </section>;
}
