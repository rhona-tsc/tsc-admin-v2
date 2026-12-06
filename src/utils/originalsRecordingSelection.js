export const takeFileIds = take => [...new Set([...(take?.stemAssetIds?.length ? take.stemAssetIds : [take?.stemAssetId]), take?.wetStemAssetId, take?.mixdownAssetId].filter(Boolean).map(String))];
export function recordingSelectionTakes(submission) {
  return (submission.takes || []).filter(take => submission.selectionMode === 'selected_ranges'
    ? (submission.selectedRanges || []).some(range => String(range.takeId) === String(take._id))
    : String(take._id) === String(submission.selectedTakeId));
}
export function defaultRecordingFileIds(takes = []) {
  return takes.flatMap(take => take.groupedContribution && take.mixdownAssetId ? [String(take.mixdownAssetId)] : (take.stemAssetIds?.length ? take.stemAssetIds : [take.stemAssetId]).filter(Boolean).map(String));
}

// Review one performance against the rest of the band, without playing the
// already-approved performance for the same role over its alternative.
export function originalReviewBackgroundTracks(submission, recordingTracks = [], submissions = []) {
  const role = String(submission.roleName || '').trim().toLowerCase();
  const excluded = new Set([String(submission.outputAssetId || ''), ...(submission.takes || []).flatMap(takeFileIds)]);
  if (submission.category === 'contribution') for (const other of submissions) {
    if (other.state === 'accepted' && other.category === 'contribution' && String(other.roleName || '').trim().toLowerCase() === role) {
      for (const id of (other.takes || []).flatMap(takeFileIds)) excluded.add(id);
    }
  }
  return recordingTracks.filter(track => !excluded.has(String(track._id)));
}
