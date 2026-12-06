import test from 'node:test';
import assert from 'node:assert/strict';
import { originalProjectListening } from './originalsListening.js';
const assets=['DI1','DI2','amp','mix'].map(_id=>({_id,originalName:_id,kind:_id==='mix'?'take_mixdown':'take_stem',state:'active',finalEligible:_id!=='mix'}));
const submission={state:'accepted',category:'contribution',roleName:'Guitar',selectionMode:'whole_take',selectedTakeId:'take',takes:[{_id:'take',stemAssetId:'DI1',stemAssetIds:['DI1','DI2','amp'],groupedContribution:true,mixdownAssetId:'mix'}]};
test('only selected DI files enter the recording reference; all source stems stay available for production',()=>{
 const input={assets,submissions:[{...submission,recordingAssetIds:['DI1','DI2']}]};
 assert.deepEqual(originalProjectListening(input).projectTracks.map(a=>a._id),['DI1','DI2']);
 assert.deepEqual(originalProjectListening({...input,useListeningMixes:false}).projectTracks.map(a=>a._id),['DI1','DI2','amp']);
 assert.equal(input.assets.length,4);
});
test('existing approvals retain their stereo mix; explicitly selecting a mix and partial ranges work',()=>{
 assert.deepEqual(originalProjectListening({assets,submissions:[submission]}).projectTracks.map(a=>a._id),['mix']);
 const selected={...submission,selectionMode:'selected_ranges',selectedRanges:[{takeId:'take',startSeconds:30,endSeconds:40}],recordingAssetIds:['DI2']};
 assert.deepEqual(originalProjectListening({assets,submissions:[selected]}).projectTracks.map(a=>[a._id,a.playbackRanges]),[['DI2',[{startSeconds:30,endSeconds:40}]]]);
 assert.deepEqual(originalProjectListening({assets,submissions:[{...submission,recordingAssetIds:['mix']}]}).projectTracks.map(a=>a._id),['mix']);
});

test('a replacement drummer is reviewed with the guide and band, without doubling the approved drums',async()=>{
 const {originalReviewBackgroundTracks}=await import('./originalsRecordingSelection.js');
 const approved={state:'accepted',category:'contribution',roleName:'Drums',takes:[{stemAssetId:'kick',stemAssetIds:['kick','snare'],mixdownAssetId:'drums'}]};
 const alternative={category:'contribution',roleName:'Drums',takes:[{stemAssetId:'newKick',mixdownAssetId:'newMix'}]};
 const tracks=['guide','bass','kick','snare','drums','newMix'].map(_id=>({_id}));
 assert.deepEqual(originalReviewBackgroundTracks(alternative,tracks,[approved]).map(t=>t._id),['guide','bass']);
 assert.deepEqual(originalReviewBackgroundTracks({...alternative,roleName:'Bass'},tracks,[approved]).map(t=>t._id),['guide','bass','kick','snare','drums']);
});
