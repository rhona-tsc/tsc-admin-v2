import {useEffect, useState} from 'react';

const checks = [
  ['incomingAdded', 'Added the new musician to the WhatsApp group'],
  ['historyShared', 'Shared the chat history, setlist, arrangements and files'],
  ['outgoingRemoved', 'Removed the cancelled musician from this group'],
];

export default function BookingWhatsappHandovers({bookingId, groupLink, apiBase, authHeaders}) {
  const [tasks,setTasks] = useState([]);
  const [confirmed,setConfirmed] = useState({});
  const [error,setError] = useState('');
  const [saving,setSaving] = useState('');
  useEffect(() => {
    let cancelled = false;
    fetch(`${apiBase}/board/bookings/${bookingId}/whatsapp-handovers`, {headers:authHeaders(),credentials:'include'})
      .then(async response => {const data=await response.json();if(!response.ok)throw new Error(data.message || 'Could not load handovers');return data;})
      .then(data => {if(!cancelled)setTasks(data.handovers || []);})
      .catch(e => {if(!cancelled)setError(e.message);});
    return () => {cancelled=true;};
  }, [bookingId,apiBase,authHeaders]);
  const complete = async task => {
    setSaving(task.key);setError('');
    try {
      const response=await fetch(`${apiBase}/board/bookings/${bookingId}/whatsapp-handovers/${task.key}/complete`, {
        method:'POST',headers:{...authHeaders(),'Content-Type':'application/json'},credentials:'include',body:JSON.stringify(confirmed[task.key]),
      });
      const data=await response.json();if(!response.ok)throw new Error(data.message || 'Could not save handover');
      setTasks(current=>current.map(item=>item.key===task.key?{...item,state:'completed'}:item));
    } catch(e) {setError(e.message);} finally {setSaving('');}
  };
  const pending=tasks.filter(task=>!['completed','superseded'].includes(task.state));
  if(!pending.length && !error)return null;
  return <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
    <div className="font-semibold">WhatsApp replacement handover</div>
    <p className="mt-1">Complete these steps in WhatsApp once the replacement is confirmed. Share all available history; forward or export older messages if WhatsApp limits what it includes.</p>
    {groupLink ? <a className="mt-2 inline-block underline" href={groupLink} target="_blank" rel="noreferrer">Open band group</a> : null}
    {pending.map(task=><div key={task.key} className="mt-3 border-t border-amber-200 pt-3">
      <div className="font-semibold">{task.role}: {task.outgoing?.name || 'Cancelled musician'} → {task.incoming?.name || 'Replacement'}</div>
      {checks.map(([key,label])=><label key={key} className="mt-2 flex items-start gap-2">
        <input type="checkbox" checked={Boolean(confirmed[task.key]?.[key])} onChange={event=>setConfirmed(current=>({...current,[task.key]:{...current[task.key],[key]:event.target.checked}}))}/>
        <span>{label}</span>
      </label>)}
      <button type="button" className="mt-3 rounded bg-amber-950 px-3 py-2 font-semibold text-white disabled:opacity-40"
        disabled={Boolean(saving) || !checks.every(([key])=>confirmed[task.key]?.[key])} onClick={()=>complete(task)}>
        {saving===task.key?'Saving…':'Mark handover complete'}
      </button>
    </div>)}
    {error ? <p role="alert" className="mt-2 text-red-700">{error}</p> : null}
  </div>;
}
