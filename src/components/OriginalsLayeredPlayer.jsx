import React, { useEffect, useMemo, useRef, useState } from 'react';
import { loadOriginalAudio } from '../utils/originalsAudio';
import { OriginalsAudioTransport } from '../utils/originalsAudioTransport';
import OriginalsMixDownload from './OriginalsMixDownload';
import OriginalsSubmittedBy from './OriginalsSubmittedBy';

const formatTime = seconds => `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.floor(Math.max(0, seconds) % 60)).padStart(2, '0')}`;
const defaults = (tracks, ids) => Object.fromEntries(tracks.map(track => [track._id, { muted: ids ? !ids.includes(String(track._id)) : false, solo: false, volume: 1 }]));

export default function OriginalsLayeredPlayer({ token, tracks = [], onTimeChange, initialSelectedIds, title, onPlaybackStarted, allowMixDownload = true }) {
  const transport = useRef(null), controller = useRef(null), callbacks = useRef({}), latest = useRef({});
  const [loading, setLoading] = useState(false), [progress, setProgress] = useState(''), [error, setError] = useState('');
  const [playing, setPlaying] = useState(false), [time, setTime] = useState(0), [duration, setDuration] = useState(0);
  const activeTracks = useMemo(() => tracks.filter(track => track?._id && (!track.state || track.state === 'active')), [tracks]);
  const trackKey = activeTracks.map(track => String(track._id)).join(':');
  const [mix, setMix] = useState(() => defaults(activeTracks, initialSelectedIds));
  latest.current = { tracks: activeTracks, mix, initialSelectedIds };
  callbacks.current = { onTimeChange, onPlaybackStarted };
  useEffect(() => {
    const stopOtherPlayer = event => { if (event.detail !== transport.current && transport.current?.playing) { setTime(transport.current.pause()); setPlaying(false); } };
    window.addEventListener('originals-playback-start', stopOtherPlayer);
    return () => window.removeEventListener('originals-playback-start', stopOtherPlayer);
  }, []);
  useEffect(() => {
    setPlaying(false); setTime(0); setDuration(0); setLoading(false); setError(''); setProgress('');
    setMix(defaults(latest.current.tracks, latest.current.initialSelectedIds));
    return () => { controller.current?.abort(); transport.current?.close().catch(() => {}); transport.current = null; };
  }, [trackKey, token]);
  useEffect(() => {
    const engine = transport.current;
    if (!engine?.playing) return;
    if (!activeTracks.some(track => !mix[track._id]?.muted)) { setTime(engine.pause()); setPlaying(false); return; }
    if (activeTracks.some(track => !mix[track._id]?.muted && !engine.buffers.has(String(track._id)))) {
      setTime(engine.pause()); setPlaying(false); setProgress('Selection changed. Press Play to load the additional audio.'); return;
    }
    engine.setMix(activeTracks, mix);
  }, [mix, activeTracks]);
  useEffect(() => {
    if (!playing) return;
    let frame;
    const tick = () => {
      const engine = transport.current; if (!engine) return;
      const at = engine.position; setTime(at); callbacks.current.onTimeChange?.(at);
      if (at >= engine.duration) { engine.pause(); setPlaying(false); return; }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  const playPause = async () => {
    if (transport.current?.playing) { setTime(transport.current.pause()); setPlaying(false); return; }
    if (loading) return;
    const request = new AbortController(); controller.current?.abort(); controller.current = request;
    setLoading(true); setError('');
    try {
      if (!transport.current) {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) throw new Error('Synchronized playback is unavailable in this browser. Please try a current browser.');
        transport.current = new OriginalsAudioTransport(new Context());
      }
      const engine = transport.current;
      // Resume within the user gesture, before awaiting network requests.
      await engine.context.resume();
      const selected = latest.current.tracks.filter(track => !latest.current.mix[track._id]?.muted);
      if (!selected.length) return;
      await engine.prepare(selected, (track, signal) => loadOriginalAudio(token, track, signal), request.signal, setProgress);
      request.signal.throwIfAborted();
      setDuration(engine.duration);
      const at = time >= engine.duration ? 0 : time;
      engine.play(latest.current.tracks.filter(track => engine.buffers.has(String(track._id))), latest.current.mix, at);
      window.dispatchEvent(new CustomEvent('originals-playback-start', { detail: engine }));
      setTime(at); setPlaying(true); setProgress(''); callbacks.current.onPlaybackStarted?.();
    } catch (failure) {
      if (!request.signal.aborted) { transport.current?.pause(); setPlaying(false); setError(failure instanceof RangeError ? 'Select fewer parts or use the stereo listening mix on this device.' : failure.message || 'Could not load the audio. Please try again.'); }
    } finally { if (!request.signal.aborted) setLoading(false); }
  };
  const seek = at => {
    const engine = transport.current, wasPlaying = engine?.playing;
    engine?.pause(); if (engine) engine.offset = at;
    if (wasPlaying) engine.play(activeTracks.filter(track => engine.buffers.has(String(track._id))), mix, at);
    setTime(at); callbacks.current.onTimeChange?.(at);
  };
  const reset = () => {
    controller.current?.abort(); transport.current?.pause(); if (transport.current) transport.current.offset = 0;
    setLoading(false); setPlaying(false); setTime(0); setProgress(''); setError('');
    callbacks.current.onTimeChange?.(0); setMix(defaults(activeTracks, initialSelectedIds));
  };
  const selectedCount = activeTracks.filter(track => !mix[track._id]?.muted).length;
  const chooseAll = included => setMix(current => Object.fromEntries(activeTracks.map(track => [track._id, { ...(current[track._id] || { volume: 1 }), muted: !included, solo: false }])));
  if (!activeTracks.length) return <p className="text-sm text-gray-500">No playable stems available.</p>;
  return <div className="rounded-lg bg-gray-950 p-4 text-white">
    <div className="flex flex-wrap items-center gap-3"><button disabled={loading || !selectedCount} onClick={playPause} className="rounded bg-white px-4 py-2 text-sm font-semibold text-black disabled:opacity-40">{loading ? 'Loading audio…' : playing ? 'Pause' : activeTracks.length > 1 ? 'Play selected stems' : 'Play'}</button><span className="text-xs text-gray-300">{formatTime(time)} / {formatTime(duration)} · {selectedCount}/{activeTracks.length} included</span><button type="button" onClick={reset} className="ml-auto rounded border px-3 py-2 text-xs">Reset</button></div>
    <div className="mt-3 flex flex-wrap gap-3 text-xs"><button type="button" disabled={loading} className="underline" onClick={() => chooseAll(true)}>Select all stems</button><button type="button" disabled={loading} className="underline" onClick={() => chooseAll(false)}>Deselect all stems</button><span className="text-gray-400">Selected files load fully, then play together on one shared audio clock.</span></div>
    {progress && <p role="status" className="mt-2 text-xs text-gray-300">{progress}</p>}
    {error && <p role="alert" className="mt-2 text-sm text-red-300">{error} <button onClick={playPause} className="underline">Try again</button></p>}
    <input aria-label="Timeline" disabled={loading || !duration} type="range" min="0" max={duration} step="0.01" value={Math.min(time, duration)} onChange={event => seek(Number(event.target.value))} className="mt-3 w-full" />
    <div className="mt-3 space-y-2">{activeTracks.map(track => {
      const controls = mix[track._id] || { muted: false, solo: false, volume: 1 };
      return <div key={track._id} className="grid grid-cols-[1fr_auto] items-center gap-2 rounded bg-gray-900 p-2 text-xs sm:grid-cols-[1fr_auto_160px]">
        <div className="min-w-0"><label className="flex min-w-0 items-start gap-2 break-words"><input disabled={loading} type="checkbox" aria-label={`Include ${track.label || track.originalName}`} checked={!controls.muted} onChange={event => setMix(current => ({ ...current, [track._id]: { ...controls, muted: !event.target.checked } }))} /><span>{track.label || track.originalName}{track.playbackRanges && <span className="block text-gray-400">Approved sections only</span>}</span></label><OriginalsSubmittedBy credit={track.submittedBy} dark /></div>
        <button disabled={loading} aria-pressed={controls.solo} onClick={() => setMix(current => ({ ...current, [track._id]: { ...controls, solo: !controls.solo } }))} className={`rounded px-2 py-1 ${controls.solo ? 'bg-amber-500 text-black' : 'bg-gray-700'}`}>Solo</button>
        <label className="col-span-2 flex items-center gap-2 sm:col-span-1"><span className="shrink-0">{Math.round(controls.volume * 100)}%</span><input aria-label={`${track.label || track.originalName} volume`} type="range" min="0" max="1" step="0.05" value={controls.volume} onChange={event => setMix(current => ({ ...current, [track._id]: { ...controls, volume: Number(event.target.value) } }))} className="min-w-0 w-full" /></label>
      </div>;
    })}</div>
    {allowMixDownload && <OriginalsMixDownload token={token} tracks={activeTracks} mix={mix} duration={duration} title={title} />}
  </div>;
}
