import { useState } from 'react';
import OriginalsDialog from './OriginalsDialog';
import { originalsRequest } from '../utils/originalsApi';

export const roundAudienceLabel = role => /^(?:piano\s*\/\s*keys|keys|keyboard|piano)$/i.test(role) ? 'Email eligible keyboardists' : `Email eligible musicians for ${role}`;
export default function OriginalsRoundAnnouncement({ token, round, title, disabled, onBusyChange, onRefresh }) {
  const [open, setOpen] = useState(false), [error, setError] = useState(''), [feedback, setFeedback] = useState('');
  const send = async () => {
    setError(''); onBusyChange(true);
    try {
      const { data } = await originalsRequest(token, { method: 'post', url: `/rounds/${round._id}/invite-eligible` });
      const result = data.invitationEmails;
      setFeedback(result.pending ? 'Your invitation emails are being prepared.' : `${result.totalQueued ?? result.queued ?? 0} invitation emails queued for eligible musicians. Previous invitations are not sent again.`);
      setOpen(false); await onRefresh();
    } catch (failure) { setError(failure.response?.data?.message || 'Could not confirm the invitation request. Refresh before trying again.'); }
    finally { onBusyChange(false); }
  };
  return <div className="mt-3">
    <button type="button" disabled={disabled || Boolean(round.recruitmentEmailRequestedAt)} onClick={() => { setError(''); setOpen(true); }} className="rounded border px-4 py-2 text-sm font-semibold disabled:opacity-50">{round.recruitmentEmailRequestedAt ? 'Invitation emails requested' : roundAudienceLabel(round.roleName)}</button>
    {round.recruitmentEmailRequestedAt && !feedback && <p className="mt-2 text-xs text-gray-600">{round.recruitmentEmailPending ? 'Preparing invitation emails…' : `${round.recruitmentEmailCount || 0} invitation emails queued for this round.`}</p>}
    {feedback && <p role="status" className="mt-2 text-sm text-emerald-800">{feedback}</p>}
    {open && <OriginalsDialog title={roundAudienceLabel(round.roleName)} busy={disabled} onClose={() => setOpen(false)}>
      <p className="text-sm">Invite matching musicians to the open <strong>{round.roleName}</strong> round for <strong>{title}</strong>?</p>
      <p className="mt-3 text-sm">This emails approved musicians who list the instrument and receive Originals opportunities. It includes a project link and the guide when available. Anyone already recording this part, privately invited or emailed for this round is excluded. Unsubscribe preferences are respected.</p>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <div className="mt-5 flex gap-3"><button type="button" disabled={disabled} onClick={send} className="rounded bg-black px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{disabled ? 'Preparing invitations…' : 'Send invitation emails'}</button><button type="button" disabled={disabled} onClick={() => setOpen(false)} className="rounded border px-4 py-2 text-sm">Cancel</button></div>
    </OriginalsDialog>}
  </div>;
}
