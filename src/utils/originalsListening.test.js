import test from 'node:test';
import assert from 'node:assert/strict';
import { originalDownloadTracks } from './originalsRoughMix.js';
import { originalRecordingTracks } from './originalsListening.js';

test('a recording backing mix includes the latest audio guide alongside approved drums while production sources stay separate', () => {
  const assets = [{ _id: 'guide-old', kind: 'guide_track', state: 'active', mimeType: 'audio/wav', createdAt: '2026-11-20' }, { _id: 'guide', originalName: 'Song.wav', kind: 'guide_track', state: 'active', mimeType: 'audio/wav', createdAt: '2026-11-27', finalEligible: false }, { _id: 'video', kind: 'demo', state: 'active', mimeType: 'video/mp4' }, { _id: 'drums', kind: 'take_stem', state: 'active' }, { _id: 'click', kind: 'click_track', state: 'active', mimeType: 'audio/wav' }];
  const submissions = [{ state: 'accepted', roleName: 'Drums', selectionMode: 'whole_take', selectedTakeId: 'take', takes: [{ _id: 'take', stemAssetId: 'drums' }] }];
  const backing = originalRecordingTracks({ assets, submissions }, { includeGuideWithApproved: true });
  assert.deepEqual(backing.map(track => track._id), ['drums', 'guide', 'click']);
  assert.equal(backing[1].label, 'Guide — Song.wav');
  assert.deepEqual(originalDownloadTracks(backing, { click: { muted: true } }, { includeReferences: true }).map(track => track._id), ['drums', 'guide']);
  assert.deepEqual(originalProjectListening({ assets, submissions, useListeningMixes: false }).projectTracks.map(track => track._id), ['drums']);
  assets[1].state = 'hidden';
  assert.deepEqual(originalRecordingTracks({ assets, submissions }, { includeGuideWithApproved: true }).map(track => track._id), ['drums', 'guide-old', 'click']);
});

test('an existing stem assigned as the listening bounce plays once while the individual mics remain downloadable', () => {
  const assets = ['kick', 'snare', 'bounce'].map(_id => ({ _id, state: 'active', kind: 'take_stem' }));
  const take = { _id: 'take', groupedContribution: true, stemAssetId: 'kick', stemAssetIds: ['kick', 'snare'], mixdownAssetId: 'bounce' };
  const submissions = [{ state: 'accepted', roleName: 'Drums', selectionMode: 'whole_take', selectedTakeId: 'take', takes: [take] }];
  const result = originalProjectListening({ assets, submissions });
  assert.deepEqual(result.projectTracks.map(track => track._id), ['bounce']); assert.equal(result.projectTracks[0].contributionMix, true);
  assert.deepEqual(originalProjectListening({ assets, submissions, useListeningMixes: false }).projectTracks.map(track => track._id), ['kick', 'snare']);
  take.groupedContribution = false;
  assert.deepEqual(originalProjectListening({ assets, submissions }).projectTracks.map(track => track._id), ['kick', 'snare']);
});

test('a grouped approval listens to the mix once and retains every production track and approval range', () => {
  const ids = Array.from({ length: 24 }, (_, index) => `mic${index}`);
  const assets = ids.map(_id => ({ _id, kind: 'take_stem', state: 'active' })).concat({ _id: 'mix', kind: 'take_mixdown', state: 'active', finalEligible: false });
  const submissions = [{ state: 'accepted', roleName: 'Drums', selectionMode: 'selected_ranges', takes: [{ _id: 'take', groupedContribution: true, stemAssetId: ids[0], stemAssetIds: ids, mixdownAssetId: 'mix' }], selectedRanges: [{ takeId: 'take', startSeconds: 10, endSeconds: 20 }] }];
  const listening = originalProjectListening({ assets, submissions }).projectTracks;
  assert.deepEqual(listening.map(track => track._id), ['mix']);
  assert.deepEqual(listening[0].playbackRanges, [{ startSeconds: 10, endSeconds: 20 }]);
  assert.equal(originalDownloadTracks(listening).length, 1);
  assert.equal(originalDownloadTracks([{ ...assets.at(-1), contributionMix: false }]).length, 0);
  const sources = originalProjectListening({ assets, submissions, useListeningMixes: false }).projectTracks;
  assert.equal(sources.length, 24); assert.ok(sources.every(track => track.kind === 'take_stem' && track.playbackRanges.length === 1));
});
import { originalProjectListening, trackIsAudibleAt } from './originalsListening.js';
const asset = (id, kind = 'take_stem', extra = {}) => ({ _id: id, kind, state: 'active', originalName: `${id}.wav`, ...extra });
const take = (id, stem) => ({ _id: id, stemAssetId: stem, mixdownAssetId: `${stem}-mixdown` });
const accepted = (id, takes, extra = {}) => ({ _id: id, roleName: 'Keys', category: 'contribution', state: 'accepted', takes, selectionMode: 'whole_take', selectedTakeId: takes[0]._id, ...extra });

test('individual reference labels match the submitted material without presenting references as a combined project', () => {
  const result = originalProjectListening({ assets: [asset('guide', 'guide_track'), asset('sample', 'demo'), asset('video', 'video_submission'), asset('original', 'initial_stem'), asset('click', 'click_track')] });
  assert.deepEqual(result.references.map(item => item.listeningLabel), ['Listen to the guide', 'Listen to the sample', 'Watch the video sample', 'Listen to the click track']);
  assert.deepEqual(result.projectTracks.map(track => track._id), ['original']);
  assert.equal(originalProjectListening({ assets: [asset('video', 'demo', { mimeType: 'video/mp4' })] }).references[0].listeningLabel, 'Watch the video sample');
});

test('combines only the original stem and selected approved takes, excluding guides, samples, clicks and full mixdowns', () => {
  const result = originalProjectListening({
    assets: [asset('original', 'initial_stem'), asset('keys'), asset('unused'), asset('keys-mixdown', 'take_mixdown'), asset('guide', 'guide_track'), asset('sample', 'demo'), asset('click', 'click_track')],
    submissions: [accepted('keys-submission', [take('unused-take', 'unused'), take('chosen', 'keys')], { selectedTakeId: 'chosen' })],
  });
  assert.deepEqual(result.projectTracks.map(item => item._id), ['original', 'keys']);
});

test('a single approved foundation stem is available in the approved stems player', () => {
  const result = originalProjectListening({ assets: [asset('keys')], submissions: [accepted('keys-submission', [take('chosen', 'keys')])] });
  assert.deepEqual(result.references, []);
  assert.deepEqual(result.projectTracks.map(track => track._id), ['keys']);
});

test('does not include pending, rejected, retracted, hidden or non-final stems in the project player', () => {
  const result = originalProjectListening({
    assets: [asset('original', 'initial_stem'), asset('pending'), asset('rejected'), asset('retracted'), asset('hidden', 'take_stem', { state: 'hidden' }), asset('not-final', 'take_stem', { finalEligible: false })],
    submissions: ['pending', 'rejected', 'retracted', 'hidden', 'not-final'].map(id => accepted(id, [take(`${id}-take`, id)], { state: id === 'pending' ? 'submitted' : ['rejected', 'retracted'].includes(id) ? id : 'accepted' })),
  });
  assert.deepEqual(result.projectTracks.map(track => track._id), ['original']);
});

test('partially approved takes retain only their selected time windows and ignore unknown takes or invalid ranges', () => {
  const result = originalProjectListening({
    assets: [asset('original', 'initial_stem'), asset('keys'), asset('unused')],
    submissions: [accepted('partial', [take('chosen', 'keys'), take('unused-take', 'unused')], {
      selectionMode: 'selected_ranges',
      selectedRanges: [{ takeId: 'chosen', startSeconds: 5, endSeconds: 12 }, { takeId: 'chosen', startSeconds: 20, endSeconds: 30 }, { takeId: 'unknown', startSeconds: 0, endSeconds: 100 }, { takeId: 'unused-take', startSeconds: 5, endSeconds: 1 }],
    })],
  });
  assert.deepEqual(result.projectTracks.map(item => item._id), ['original', 'keys']);
  const keys = result.projectTracks[1];
  for (const [time, audible] of [[0, false], [5, true], [11.9, true], [12, false], [20, true], [30, false]]) assert.equal(trackIsAudibleAt(keys, time), audible);
});

test('deduplicates stems and does not guess when an approval has no selected take', () => {
  const selected = accepted('selected', [take('take', 'keys')]);
  const result = originalProjectListening({ assets: [asset('original', 'initial_stem'), asset('keys'), asset('unknown')], submissions: [selected, selected, accepted('missing', [take('other', 'unknown')], { selectedTakeId: null })] });
  assert.deepEqual(result.projectTracks.map(item => item._id), ['original', 'keys']);
});

test('a selected grouped take layers all its stems with the same approval windows, excluding alternatives and mixdowns', () => {
  const grouped = accepted('group', [take('chosen', 'lead')], { selectionMode: 'selected_ranges', selectedRanges: [{ takeId: 'chosen', startSeconds: 2, endSeconds: 6 }] });
  grouped.takes[0].stemAssetIds = ['lead', 'harmony', 'double'];
  grouped.takes[0].wetStemAssetId = 'effect';
  const result = originalProjectListening({ assets: ['lead','harmony','double','effect'].map(id => asset(id)), submissions: [grouped] });
  assert.deepEqual(result.projectTracks.map(item => item._id), ['lead','harmony','double']);
  for (const track of result.projectTracks) { assert.equal(trackIsAudibleAt(track, 1), false); assert.equal(trackIsAudibleAt(track, 3), true); assert.equal(trackIsAudibleAt(track, 6), false); }
});

test('temporary production stems play until a valid approved replacement for their role exists', () => {
  const placeholder = asset('temporary-keys', 'temporary_stem', { finalEligible: false, replacementRoleName: 'Keys' });
  const assets = [placeholder, asset('real-keys'), asset('bass')];
  const chosen = accepted('keys-recording', [take('chosen', 'real-keys')]);
  assert.deepEqual(originalProjectListening({ assets }).projectTracks.map(track => track._id), ['temporary-keys']);
  for (const extra of [{ state: 'submitted' }, { state: 'rejected' }, { roleName: 'Bass' }, { selectedTakeId: 'missing' }]) {
    assert.ok(originalProjectListening({ assets, submissions: [{ ...chosen, ...extra }] }).projectTracks.some(track => track._id === 'temporary-keys'));
  }
  assert.deepEqual(originalProjectListening({ assets, submissions: [chosen] }).projectTracks.map(track => track._id), ['real-keys']);
  assert.deepEqual(originalProjectListening({ assets, submissions: [{ ...chosen, state: 'retracted' }] }).projectTracks.map(track => track._id), ['temporary-keys']);
});
