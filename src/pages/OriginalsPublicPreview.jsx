import React, { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { originalsRequest } from '../utils/originalsApi';
import { loginPathFor } from '../utils/loginReturnPath';

export default function OriginalsPublicPreview() {
  const { id } = useParams();
  const location = useLocation();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const login = loginPathFor(location), signup = `${login}&mode=signup`;
  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError('');
    originalsRequest(null, { method: 'get', url: `/public/projects${id ? `/${id}` : ''}`, signal: controller.signal })
      .then(({ data }) => setData(data))
      .catch(e => { if (!controller.signal.aborted) setError(e.response?.data?.message || 'Could not load the project. Please try again.'); });
    return () => controller.abort();
  }, [id]);
  const project = data?.project;
  return <div className="min-h-screen bg-slate-50 text-slate-800">
    <header className="border-b bg-white px-5 py-5"><div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4"><Link to="/originals" className="font-semibold tracking-wide">THE SUPREME COLLECTIVE<span className="mt-1 block text-xs font-normal tracking-normal text-slate-500">Musician portal · Originals</span></Link><nav className="flex items-center gap-3" aria-label="Musician account"><Link to={login} className="rounded border px-4 py-2 text-sm">Sign in</Link><Link to={signup} className="rounded bg-black px-4 py-2 text-sm font-semibold text-white">Create an account</Link></nav></div></header>
    <main className="mx-auto max-w-5xl px-5 py-10">
      {id && <Link to="/originals" className="mb-6 inline-block text-sm underline">← Browse original projects</Link>}
      {error ? <p role="alert" className="rounded border border-red-200 bg-white p-6">{error}</p> : !data ? <p role="status">Loading Originals…</p> : project ? <>
        <p className="text-xs font-semibold tracking-widest text-rose-700">TSC ORIGINALS</p><h1 className="mt-3 text-3xl font-bold sm:text-4xl">{project.title}</h1><p className="mt-3 text-sm text-slate-600">A collaboration by {project.ownerName}</p>
        <div className="mt-4 flex flex-wrap gap-2">{project.genres.map(g => <span key={g} className="rounded-full bg-rose-50 px-3 py-1 text-xs text-rose-900">{g}</span>)}</div>
        <section className="mt-8 rounded-xl border bg-white p-6"><h2 className="font-semibold">About the song</h2><p className="mt-4 whitespace-pre-wrap leading-relaxed">{project.description}</p></section>
        <section className="mt-6 rounded-xl border bg-white p-6"><h2 className="font-semibold">Recording progress</h2><ul className="mt-4 grid gap-3 sm:grid-cols-2">{[...project.roles].sort((a,b)=>(a.recordingOrder ?? 99)-(b.recordingOrder ?? 99)).map(r => <li key={r.name} className="rounded-lg bg-slate-50 p-4"><h3 className="font-semibold">{r.name}</h3><p className="mt-1 text-sm">{r.status}</p>{r.availablePlaces != null && <p className="mt-1 text-sm text-rose-800">{r.availablePlaces ? `${r.availablePlaces} recording ${r.availablePlaces === 1 ? 'place' : 'places'} available` : 'All recording places currently reserved'}</p>}</li>)}</ul></section>
        <section className="mt-6 rounded-xl bg-slate-900 p-6 text-white"><h2 className="text-xl font-semibold">Fancy being part of it?</h2><p className="mt-3 leading-relaxed">Sign in or create a musician account to hear the guide, read the recording notes and reserve an available place. Your account keeps your recordings, agreements and credits together.</p><div className="mt-5 flex flex-wrap gap-3"><Link to={signup} className="rounded bg-[#ff6667] px-5 py-3 font-semibold text-black">Create a musician account</Link><Link to={login} className="rounded border border-white/50 px-5 py-3">Sign in to take part</Link></div><p className="mt-4 text-sm text-slate-300">Record from home. This is a collaboration rather than a paid session booking; accepted contributions have royalty shares under the project agreements.</p></section>
      </> : <>
        <p className="text-xs font-semibold tracking-widest text-rose-700">TSC ORIGINALS</p><h1 className="mt-3 text-3xl font-bold">Make original music together</h1><p className="mt-4 max-w-2xl leading-relaxed">Explore the songs we’re building, find a part you’d love to play, or bring an idea of your own. Browse the projects here, then sign in or create an account to listen and take part.</p>
        <div className="mt-8 grid gap-5 md:grid-cols-2">{data.projects.map(p => <article key={p._id} className="rounded-xl border bg-white p-6"><h2 className="text-xl font-semibold">{p.title}</h2><p className="mt-2 text-sm text-slate-500">By {p.ownerName}</p><p className="mt-4 line-clamp-4 leading-relaxed">{p.description}</p><Link to={`/originals/${p._id}`} className="mt-5 inline-block rounded bg-black px-4 py-2 text-sm text-white">Explore the project</Link></article>)}</div>{!data.projects.length && <p className="mt-8">No projects are available to browse just yet.</p>}
      </>}
    </main><footer className="mx-auto max-w-5xl px-5 py-6 text-xs text-slate-500">The Supreme Collective · A space for musicians to connect, record and collaborate.</footer>
  </div>;
}
