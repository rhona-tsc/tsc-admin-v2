const idOf = value => String(value?._id || value || '');
const roleKey = value => String(value || '').trim().toLowerCase();
const active = asset => asset?._id && (!asset.state || asset.state === 'active');
// A contributor can reuse a bounce previously uploaded as a regular stem. Its
// explicit mix assignment, rather than its original upload category, controls
// playback. Legacy optional mixes may contain a guide and stay separate.
export const originalTakeListeningMix = (take, assets = []) => take?.groupedContribution && assets.find(asset => active(asset)
  && idOf(asset._id) === idOf(take.mixdownAssetId) && ['take_mixdown', 'take_stem'].includes(asset.kind));
const referenceLabels = {
  guide_track: 'Listen to the guide',
  demo: 'Listen to the sample',
  voice_note: 'Listen to the voice note',
  video_submission: 'Watch the video sample',
  initial_stem: 'Listen to the original stem',
  click_track: 'Listen to the click track',
};

export function originalProjectListening({ assets = [], submissions = [], useListeningMixes = true } = {}) {
  const available = new Map(assets.filter(active).map(asset => [idOf(asset._id), asset]));
  const references = assets.filter(asset => active(asset) && referenceLabels[asset.kind]).map(asset => ({
    ...asset, listeningLabel: asset.mimeType?.startsWith("video/") ? "Watch the video sample" : referenceLabels[asset.kind],
  }));
  const layers = new Map();
  for (const asset of available.values()) {
    if (asset.kind === 'temporary_stem') layers.set(idOf(asset._id), { ...asset, label: `${asset.replacementRoleName || 'Starting part'} — temporary` });
    if (asset.kind === 'initial_stem' && asset.finalEligible !== false) layers.set(idOf(asset._id), { ...asset, label: 'Original stem' });
  }
  const replacedRoles = new Set();
  const recordingIds = (submission, take) => {
    if (useListeningMixes && Array.isArray(submission.recordingAssetIds)) {
      const files = [...(take.stemAssetIds?.length ? take.stemAssetIds : [take.stemAssetId]), take.wetStemAssetId, take.mixdownAssetId].filter(Boolean).map(idOf);
      return submission.recordingAssetIds.map(idOf).filter(id => files.includes(id));
    }
    return useListeningMixes && originalTakeListeningMix(take, assets) ? [take.stemAssetId] : take.stemAssetIds?.length ? take.stemAssetIds : [take.stemAssetId];
  };
  const addTake = (submission, take, ranges) => {
    const explicitFiles = useListeningMixes && Array.isArray(submission.recordingAssetIds);
    const mix = !explicitFiles && useListeningMixes && originalTakeListeningMix(take, assets);
    const useMix = Boolean(mix);
    const asset = useMix ? mix : available.get(idOf(take?.stemAssetId));
    if (!asset || (!useMix && (!['take_stem', ...(explicitFiles ? ['take_mixdown'] : [])].includes(asset.kind) || (!explicitFiles && asset.finalEligible === false)))) return;
    replacedRoles.add(roleKey(submission.roleName));
    const key = idOf(asset._id);
    const existing = layers.get(key);
    // An entire approved take supersedes any partial ranges of that same stem.
    if (existing && !existing.playbackRanges) return;
    layers.set(key, {
      ...asset, ...(useMix ? { contributionMix: true } : {}), label: useMix ? `${submission.roleName} — listening mix` : take.stemAssetIds?.length > 1 ? `${submission.roleName} — ${asset.originalName}` : submission.roleName || asset.originalName,
      ...(ranges ? { playbackRanges: [...(existing?.playbackRanges || []), ...ranges] } : {}),
    });
  };
  for (const submission of submissions) {
    if (submission.state !== 'accepted' || (submission.category && submission.category !== 'contribution')) continue;
    if (submission.selectionMode === 'whole_take') {
      const take = (submission.takes || []).find(take => idOf(take._id) === idOf(submission.selectedTakeId));
      if (take) for (const stemAssetId of recordingIds(submission, take)) addTake(submission, { ...take, stemAssetId });
    } else if (submission.selectionMode === 'selected_ranges') {
      for (const take of submission.takes || []) {
        const ranges = (submission.selectedRanges || []).filter(range => idOf(range.takeId) === idOf(take._id)
          && Number.isFinite(range.startSeconds) && Number.isFinite(range.endSeconds)
          && range.startSeconds >= 0 && range.endSeconds > range.startSeconds)
          .map(({ startSeconds, endSeconds }) => ({ startSeconds, endSeconds }));
        if (ranges.length) for (const stemAssetId of recordingIds(submission, take)) addTake(submission, { ...take, stemAssetId }, ranges);
      }
    }
  }
  const projectTracks = [...layers.values()].filter(asset => asset.kind !== 'temporary_stem' || !replacedRoles.has(roleKey(asset.replacementRoleName)));
  return { references: projectTracks.length ? references.filter(asset => asset.kind !== "initial_stem") : references, projectTracks };

}

export const trackIsAudibleAt = (track, time) => !track.playbackRanges
  || track.playbackRanges.some(range => time >= range.startSeconds && time < range.endSeconds);

export function originalRecordingTracks(input, { includeGuideWithApproved = false } = {}) {
  const { references, projectTracks } = originalProjectListening(input);
  const clicks = references.filter(asset => asset.kind === 'click_track');
  const guides = references.filter(asset => asset.kind === 'guide_track' && asset.mimeType?.startsWith('audio/'));
  const demos = references.filter(asset => asset.kind === 'demo' && asset.mimeType?.startsWith('audio/'));
  const guide = (guides.length ? guides : demos).sort((a, b) => (new Date(a.createdAt || 0) - new Date(b.createdAt || 0)) || String(a._id).localeCompare(String(b._id))).at(-1);
  return [...projectTracks, ...((!projectTracks.length || includeGuideWithApproved) && guide ? [{ ...guide, label: `Guide — ${guide.originalName}` }] : []), ...clicks];
}
