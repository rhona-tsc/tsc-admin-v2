export function originalActiveRecordingWindows(roundId, reservations = [], submissions = [], now = Date.now()) {
  return [...reservations.filter(r => String(r.roundId) === String(roundId) && r.state === 'active' && r.slotHeld !== false && new Date(r.expiresAt).getTime() > now).map(r => r.expiresAt),
    ...submissions.filter(s => String(s.roundId) === String(roundId) && s.state === 'submitted' && s.revisionSession?.status === 'editing' && new Date(s.revisionSession.expiresAt).getTime() > now).map(s => s.revisionSession.expiresAt)];
}
