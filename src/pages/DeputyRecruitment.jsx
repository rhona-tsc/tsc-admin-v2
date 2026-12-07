import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { backendUrl } from '../App';

const key = 'band-salsa-latin-deputies';
const endpoint = () => `${backendUrl}/api/deputy-recruitment/campaigns/${key}`;
const inputClass = 'mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900';
const errorMessage = e => e?.response?.data?.message || 'We could not connect. Please try again.';

export default function DeputyRecruitment({ firstName = '', lastName = '', email = '', phone = '' }) {
  const [params] = useSearchParams();
  const [campaign, setCampaign] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { axios.get(endpoint()).then(r => setCampaign(r.data.campaign)).catch(e => setError(errorMessage(e))); }, []);

  const submit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const roles = data.getAll('roles'); data.delete('roles'); data.set('roles', JSON.stringify(roles));
    data.set('source', params.get('source') || 'direct'); data.set('consent', data.get('consent') === 'on' ? 'true' : 'false');
    if (!roles.length) { setError('Select at least one role.'); return; }
    const file = data.get('photo');
    if (!file?.size || file.size > 5 * 1024 * 1024) { setError('Upload a photo no larger than 5 MB.'); return; }
    setBusy(true); setError('');
    try { const response = await axios.post(`${endpoint()}/applications`, data); setSuccess(response.data.message); }
    catch(e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  };

  return <main className="mx-auto max-w-3xl px-5 py-10 text-gray-900">
    <p className="text-sm font-bold uppercase tracking-widest text-[#b53639]">The Supreme Collective</p>
    <h1 className="mt-3 text-3xl font-bold">Band Salsa — regular deputies</h1>
    <p className="mt-4">We’re expanding our pool of experienced salsa and Latin musicians for paid bookings across the UK. Musicians of all backgrounds are welcome; relevant performance experience is what matters.</p>
    <p className="mt-3 text-sm text-gray-600">This is an application to our regular deputy pool. Dates, location and fees are agreed for each booking. Applying does not guarantee work or add you to the approved roster.</p>
    <p className="mt-3 text-sm text-gray-600">Already have a Supreme Collective profile? Use the same email address so we can match your application. You do not need to create another profile.</p>
    {error && <p role="alert" className="my-5 rounded-lg bg-red-50 p-4 text-red-800">{error}</p>}
    {success ? <section role="status" className="mt-8 rounded-xl border border-green-300 bg-green-50 p-6"><h2 className="text-xl font-semibold">Application recorded</h2><p className="mt-2">{success}</p></section> : campaign && <form onSubmit={submit} className="mt-8 space-y-6 rounded-2xl border bg-white p-5 sm:p-8">
      <div className="grid gap-4 sm:grid-cols-2">
        <label>First name *<input name="firstName" autoComplete="given-name" defaultValue={firstName} maxLength={100} required className={inputClass}/></label>
        <label>Last name *<input name="lastName" autoComplete="family-name" defaultValue={lastName} maxLength={100} required className={inputClass}/></label>
        <label>Email *<input name="email" type="email" autoComplete="email" defaultValue={email} maxLength={254} required className={inputClass}/></label>
        <label>Mobile<input name="phone" type="tel" autoComplete="tel" defaultValue={phone} maxLength={60} className={inputClass}/></label>
      </div>
      <fieldset><legend className="font-semibold">Which role(s) are you applying for? *</legend><div className="mt-3 grid grid-cols-2 gap-3">{campaign.roles.map(role => <label key={role} className="flex items-center gap-2"><input type="checkbox" name="roles" value={role}/>{role}</label>)}</div></fieldset>
      <label className="block">Town/city and usual travel area *<input name="base" required maxLength={200} placeholder="e.g. London; happy to travel across the South East" className={inputClass}/></label>
      <label className="block">Your salsa / Latin performance experience *<textarea name="experience" required maxLength={4000} rows={4} placeholder="Bands, styles and repertoire you perform confidently" className={inputClass}/></label>
      <label className="block">Performance languages<input name="languages" maxLength={500} placeholder="If you sing, which languages do you perform in?" className={inputClass}/></label>
      <label className="block">Transport, kit and PA<textarea name="transport" maxLength={1000} rows={2} placeholder="Do you drive? Can you bring your kit or provide PA?" className={inputClass}/></label>
      <label className="block">Performance video link *<input name="videoUrl" type="url" pattern="https://.*" required maxLength={2000} placeholder="https://…" className={inputClass}/><span className="mt-1 block text-sm text-gray-600">A public or unlisted link showing you performing your chosen role, ideally salsa or Latin repertoire. Please check we can view it without requesting access.</span></label>
      <label className="block">Your photo *<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" required className="mt-2 block w-full text-sm"/><span className="mt-1 block text-sm text-gray-600">JPEG, PNG or WebP, maximum 5 MB.</span></label>
      <label className="hidden" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off"/></label>
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="consent" required className="mt-1"/><span>I agree that The Supreme Collective may store these details and contact me about my Band Salsa deputy application. My application will be reviewed by the team and will not be published automatically.</span></label>
      <button disabled={busy} className="rounded-full bg-[#b53639] px-6 py-3 font-semibold text-white disabled:opacity-50">{busy ? 'Submitting…' : 'Submit application'}</button>
    </form>}
    {!campaign && !error && <p role="status" className="mt-6">Loading application…</p>}
  </main>;
}

export function DeputyRecruitmentReview({ token }) {
  const [applications, setApplications] = useState([]);
  const [filter, setFilter] = useState('new');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const headers = { Authorization: `Bearer ${token}`, token };
  useEffect(() => {
    axios.get(`${endpoint()}/applications`, { headers: { Authorization: `Bearer ${token}`, token } }).then(r => setApplications((r.data.applications || []).map(a => ({ ...a, savedStatus: a.status })))).catch(e => setError(errorMessage(e)));
  }, [token]);
  const save = async app => {
    setBusy(app._id); setError(''); setNotice('');
    try { await axios.patch(`${endpoint()}/applications/${app._id}`, { status: app.status, reviewNotes: app.reviewNotes }, { headers }); setApplications(list => list.map(a => a._id === app._id ? { ...a, savedStatus: app.status } : a)); setNotice(`Saved review for ${app.firstName} ${app.lastName}.`); }
    catch(e) { setError(errorMessage(e)); }
    finally { setBusy(''); }
  };
  const edit = (id, patch) => setApplications(list => list.map(a => a._id === id ? { ...a, ...patch } : a));
  return <main className="mx-auto max-w-5xl py-5 text-gray-900">
    <h1 className="text-2xl font-bold">Band Salsa recruitment applications</h1>
    <p className="mt-2">Applications are separate from the approved roster. Profile matches are suggestions based on the submitted email; confirm identity before inviting or allocating anyone.</p>
    <div className="my-5 flex flex-wrap gap-4 text-sm"><Link className="underline" to="/regular-deputies">Regular deputies</Link><Link className="underline" to="/deputy-recruitment/band-salsa">Public application page</Link><span>{applications.length} application(s)</span></div>
    <label>Show <select value={filter} onChange={e => setFilter(e.target.value)} className="ml-2 rounded border p-2"><option value="all">All</option><option value="new">New</option><option value="shortlisted">Shortlisted</option><option value="dismissed">Dismissed</option></select></label>
    {error && <p role="alert" className="my-4 text-red-700">{error}</p>}{notice && <p role="status" className="my-4 text-green-800">{notice}</p>}
    <div className="mt-5 space-y-5">{applications.filter(a => filter === 'all' || a.savedStatus === filter).map(app => <article key={app._id} className="rounded-xl border bg-white p-5">
      <div className="flex flex-wrap gap-5"><img src={app.photoUrl} alt={`${app.firstName} ${app.lastName}`} className="h-28 w-28 rounded-lg object-cover"/><div className="min-w-0 flex-1"><h2 className="text-xl font-semibold">{app.firstName} {app.lastName}</h2><p>{app.roles.join(', ')} · {app.base}</p><p className="break-all text-sm">{app.email} {app.phone && `· ${app.phone}`}</p><p className="mt-1 text-sm text-gray-500">Source: {app.source} · {new Date(app.createdAt).toLocaleDateString('en-GB')}</p><a href={app.videoUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block underline">Watch performance video</a></div></div>
      <p className="mt-4 whitespace-pre-wrap">{app.experience}</p>{app.languages && <p className="mt-2 text-sm">Languages: {app.languages}</p>}{app.transport && <p className="mt-2 text-sm">Transport / PA: {app.transport}</p>}
      <p className="mt-4 text-sm">{app.suggestedProfile ? <>Possible existing profile: <Link className="underline" to={`/musician/${app.suggestedProfile.musicianSlug}`}>{app.suggestedProfile.firstName} {app.suggestedProfile.lastName}</Link> — identity unverified</> : app.ambiguousProfileMatch ? 'Multiple email matches — check identity before linking.' : 'No existing email match. Review before creating or inviting a profile.'}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-[180px_1fr]"><label>Review status<select value={app.status} onChange={e => edit(app._id, { status: e.target.value })} className={inputClass}><option value="new">New</option><option value="shortlisted">Shortlisted</option><option value="dismissed">Dismissed</option></select></label><label>Review notes<textarea value={app.reviewNotes || ''} onChange={e => edit(app._id, { reviewNotes: e.target.value })} maxLength={3000} rows={2} className={inputClass}/></label></div>
      <button onClick={() => save(app)} disabled={busy === app._id} className="mt-3 rounded-lg bg-black px-4 py-2 text-white disabled:opacity-50">{busy === app._id ? 'Saving…' : 'Save review'}</button>
    </article>)}</div>
    {!applications.length && !error && <p className="mt-6">No applications yet. New submissions will appear here with their photo and video.</p>}
  </main>;
}
