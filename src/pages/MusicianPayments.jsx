import React, { useEffect, useState } from 'react';
import PaymentTermsManagement from '../components/PaymentTermsManagement';
import StarlingBatches from '../components/StarlingBatches';

const API = (import.meta.env.VITE_ADMIN_API_BASE || `${import.meta.env.VITE_BACKEND_URL || ''}/api`).replace(/\/$/, '');
const money = pence => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(Number(pence || 0) / 100);
const date = iso => iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Needs checking';
const states = { cancelled: 'Cancelled — excluded', paye: 'PAYE tally only', paye_review: 'PAYE — check allocation or fee', already_paid: 'Payment already recorded', needs_review: 'Needs checking', scheduled: 'Planned', due: 'Ready for Monday run', awaiting_funds: 'Waiting for performance funds', reserved: 'Reserved in a Starling file' };

export default function MusicianPayments() {
  const [month, setMonth] = useState(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit' }).format(new Date()).split('/').reverse().join('-'));
  const [data, setData] = useState(null), [error, setError] = useState(''), [loading, setLoading] = useState(false);
  const [previews, setPreviews] = useState({ notices: [], loading: true });
  const [revision, setRevision] = useState(0), [savingNotices, setSavingNotices] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    let active = true;
    setLoading(true); setError(''); setData(null); setPreviews({ notices: [], loading: true });
    const token = localStorage.getItem('token') || localStorage.getItem('authToken') || sessionStorage.getItem('token') || '';
    const request = async (suffix, timeout) => {
      const timerAbort = new AbortController();
      const stop = () => timerAbort.abort();
      abort.signal.addEventListener('abort', stop, { once: true });
      const timer = setTimeout(stop, timeout);
      try {
        const url = `${API}/finance/musician-payments${suffix}?month=${encodeURIComponent(month)}`;
        const response = await fetch(url, { headers: { Authorization: `Bearer ${token}`, token }, signal: timerAbort.signal });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.message || `Request failed (${response.status}).`);
        if (!body || !Object.keys(body).length) throw new Error('The server did not return payment data.');
        return body;
      } finally {
        clearTimeout(timer);
        abort.signal.removeEventListener('abort', stop);
      }
    };
    request('', 18000).then(body => { if (active) setData(body); })
      .catch(err => { if (active) setError(err.name === 'AbortError' ? 'The payment plan took too long to load.' : err.message); })
      .finally(() => { if (active) setLoading(false); });
    request('/notification-previews', 22000)
      .then(body => { if (active) setPreviews({ notices: body.notices || [], loading: false }); })
      .catch(() => { if (active) setPreviews({ notices: [], error: true, loading: false }); });
    return () => { active = false; abort.abort(); };
  }, [month, revision]);
  const updateNotices = async () => {
    setSavingNotices(true); setError('');
    try {
      const token = localStorage.getItem('token') || localStorage.getItem('authToken') || sessionStorage.getItem('token') || '';
      const response = await fetch(`${API}/finance/musician-payments/notifications`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, token }, body: JSON.stringify({ enabled: !data.noticesEnabled }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.message || 'Could not change notifications'); setRevision(value => value + 1);
    } catch (err) { setError(err.message); } finally { setSavingNotices(false); }
  };
  const noticeGroups = Object.values(previews.notices.filter(n => n.body).reduce((groups, notice) => { const key = `${notice.bookingId}:${notice.kind}`; if (!groups[key]) groups[key] = { ...notice, names: [] }; groups[key].names.push(notice.name); return groups; }, {}));
  const paymentStatus = item => {
    const record = data?.starling?.batches.filter(b => b.status !== 'void').flatMap(b => b.entries).find(record => record.key === item.key && record.status !== 'void');
    return record?.status === 'paid' ? 'Bank payment confirmed' : record?.status === 'reserved' ? 'Reserved in Starling file' : states[item.state] || item.state;
  };
  const downloadPayroll = () => {
    const rows = [['Month', 'Musician', 'Completed gigs', 'Gross fees before payroll deductions', 'Travel expenses for payroll review', 'Future confirmed gig fees', 'Items needing review'], ...(data?.payroll || []).map(row => [row.month, row.name, row.gigs, (row.earnedFeePence / 100).toFixed(2), (row.earnedExpensesPence / 100).toFixed(2), (row.forecastFeePence / 100).toFixed(2), row.needsReview])];
    const csv = rows.map(row => row.map(cell => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `ewan-paye-earnings-${month}.csv`; link.click(); URL.revokeObjectURL(url);
  };
  return <main className="w-full p-5 text-gray-800">
    <div className="mb-5 flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-2xl font-semibold">Musician payments</h1><p className="mt-1 text-sm text-gray-600">Planned post-gig payments and Ewan’s monthly PAYE earnings.</p></div><label className="text-sm font-medium">Gig month<input type="month" value={month} onChange={event => { if (event.target.value) setMonth(event.target.value); }} className="ml-3 rounded border p-2" /></label></div>
    <div className="mb-5 rounded-xl border border-blue-200 bg-blue-50 p-4"><b>Starling Monday batches — you upload and approve the bank file</b><p className="mt-1 text-sm">Completed gigs are paid in the Monday run once performance funds reach TSC. Creating or downloading a file does not send money or mark anyone paid. Existing different musician terms require agreement before they change.</p></div>
    <div className="mb-6 grid gap-4 md:grid-cols-3">
      <section className="rounded-xl border bg-white p-4"><h2 className="font-semibold">Contractor payment rule</h2><p className="mt-2 text-sm">Monday payments for completed gigs from the previous Monday–Sunday, plus older unpaid fees once funds reach TSC. Cancelled gigs are excluded. Encore earnings must be confirmed as received by TSC, rather than simply paid to the agent.</p></section>
      <section className="rounded-xl border bg-white p-4"><h2 className="font-semibold">Ewan’s PAYE earnings</h2><p className="mt-2 text-sm">Ewan is excluded from contractor transfers, including the existing deputy payout runner. Completed, confirmed gigs feed the monthly gross-fee tally. Travel is separate. PAYE deductions and payroll payment are handled by payroll.</p></section>
      <section className="rounded-xl border bg-white p-4"><h2 className="font-semibold">Unpaid client balance</h2><p className="mt-2 text-sm">Notify the band as soon as the invoice is overdue, weekly before the gig, daily in its final seven days, and when paid. Agency payment arrangements are shown before the gig. Existing agreed musician terms remain binding until a change is expressly agreed.</p><p className="mt-2 text-sm font-medium">Band emails: {!data ? 'Checking…' : data.noticesEnabled ? 'ON' : 'OFF'}</p>{data && <button disabled={savingNotices} onClick={updateNotices} className="mt-2 rounded border px-3 py-2 text-sm disabled:opacity-50">{savingNotices ? 'Saving…' : data.noticesEnabled ? 'Turn off band balance emails' : 'Enable band balance emails'}</button>}</section>
    </div>
    {error && <p role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-4 text-red-800">{error} <button type="button" className="ml-2 underline" onClick={() => setRevision(value => value + 1)}>Retry</button></p>}
    {loading && <p role="status">Loading payment plan…</p>}
    {data && <>
      {data.starling && <StarlingBatches data={data} onChanged={() => setRevision(value => value + 1)} />}
      <PaymentTermsManagement data={data} onChanged={() => setRevision(value => value + 1)} />
      <section className="mb-6 rounded-xl border bg-white p-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Ewan’s monthly PAYE tally</h2><button onClick={downloadPayroll} className="rounded border px-3 py-2 text-sm">Download payroll tally</button></div>
        {!data.payroll.length ? <p className="mt-3 text-sm text-gray-500">No allocated Ewan gigs in this month.</p> : data.payroll.map(row => <div key={row.month} className="mt-4 grid gap-4 sm:grid-cols-4"><div><p className="text-sm text-gray-500">Completed gigs: gross fees</p><b>{money(row.earnedFeePence)}</b><p className="text-xs">{row.gigs} confirmed completed gigs</p></div><div><p className="text-sm text-gray-500">Travel expenses</p><b>{money(row.earnedExpensesPence)}</b></div><div><p className="text-sm text-gray-500">Future confirmed fees</p><b>{money(row.forecastFeePence)}</b></div><div><p className="text-sm text-gray-500">Allocations or fees to check</p><b>{row.needsReview}</b></div></div>)}
      </section>
      <section className="mb-6"><h2 className="mb-3 text-lg font-semibold">Planned musician payments</h2><div className="overflow-x-auto rounded-xl border"><table className="min-w-full text-left text-sm"><thead className="bg-gray-100"><tr>{['Gig date', 'Planned payment', 'Booking', 'Musician', 'Fee including travel', 'Status'].map(label => <th key={label} className="p-3">{label}</th>)}</tr></thead><tbody>{data.payments.map(item => <tr key={item.key} className="border-t bg-white align-top"><td className="whitespace-nowrap p-3">{date(item.eventDate)}</td><td className="whitespace-nowrap p-3">{item.treatment === 'PAYE' ? 'Monthly payroll tally' : date(item.dueDate)}</td><td className="p-3">{item.bookingRef}</td><td className="p-3"><b>{item.name}</b><p className="text-xs text-gray-500">{item.roles.join(', ')}</p>{item.treatment === 'Contractor' && !item.clientPaid && <p className="mt-1 text-xs text-amber-800">Performance funds not yet received by TSC</p>}</td><td className="p-3">{money(item.amountPence)}</td><td className="max-w-sm p-3"><b>{paymentStatus(item)}</b>{item.reasons.length > 0 && <ul className="mt-1 list-disc pl-4 text-xs text-gray-600">{item.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>}</td></tr>)}</tbody></table>{!data.payments.length && <p className="bg-white p-4 text-sm">No allocated musicians found for this month.</p>}</div></section>
      <section><h2 className="mb-3 text-lg font-semibold">Band notice previews</h2><p className="mb-3 text-sm text-gray-500">Updates currently due under the overdue / weekly / daily / paid schedule. Enabling emails starts the automatic schedule; previews send no messages.</p>{previews.loading && <p role="status" className="text-sm">Loading band notice previews…</p>}{previews.error && <p className="text-sm">Band notice previews are unavailable. <button type="button" className="underline" onClick={() => setRevision(value => value + 1)}>Retry</button></p>}{!previews.loading && !previews.error && !noticeGroups.length && <p className="text-sm">No band balance updates are due for this month right now.</p>}{noticeGroups.map(notice => <article key={`${notice.bookingId}:${notice.kind}`} className="mb-3 rounded-xl border bg-white p-4"><h3 className="font-semibold">{notice.subject}</h3><p className="mt-1 text-xs text-gray-500">Gig: {date(notice.eventDate)} · Invoice due: {date(notice.dueDate)} · Recipients: {notice.names.join(', ')}</p><p className="mt-3 whitespace-pre-wrap text-sm">{notice.body}</p></article>)}{previews.notices.filter(n => n.state === 'delivery_needs_checking').map((notice, index) => <p key={index} className="mt-2 text-sm text-red-800">{notice.bookingRef} · {notice.name}: delivery needs checking before another update can be sent.</p>)}</section>
    </>}
  </main>;
}
