export const takeFileIds = take => [...new Set([...(take?.stemAssetIds?.length ? take.stemAssetIds : [take?.stemAssetId]), take?.wetStemAssetId, take?.mixdownAssetId].filter(Boolean).map(String))];
export function recordingSelectionTakes(submission) {
  return (submission.takes || []).filter(take => submission.selectionMode === 'selected_ranges'
    ? (submission.selectedRanges || []).some(range => String(range.takeId) === String(take._id))
    : String(take._id) === String(submission.selectedTakeId));
}
export function defaultRecordingFileIds(takes = []) {
  return takes.flatMap(take => take.groupedContribution && take.mixdownAssetId ? [String(take.mixdownAssetId)] : (take.stemAssetIds?.length ? take.stemAssetIds : [take.stemAssetId]).filter(Boolean).map(String));
}
