import test from 'node:test';
import assert from 'node:assert/strict';
import {initialVoiceAudioPart,nextVoiceAudioPart} from './voiceCallPlayback.js';
const recording={parts:[{key:'name'},{key:'phone'},{key:'email'}]};
test('email links select an existing answer; invalid or unavailable parts fall back safely',()=>{
 assert.equal(initialVoiceAudioPart(recording,'?listen=1&answer=email'),'email');
 assert.equal(initialVoiceAudioPart(recording,'?listen=1&answer=../../secret'),'name');
 assert.equal(initialVoiceAudioPart({parts:[]},'?answer=email'),'');
 assert.equal(initialVoiceAudioPart(undefined),'');
});
test('playing all answers follows captured order and stops at the end',()=>{
 assert.equal(nextVoiceAudioPart(recording,'name'),'phone');
 assert.equal(nextVoiceAudioPart(recording,'phone'),'email');
 assert.equal(nextVoiceAudioPart(recording,'email'),'');
 assert.equal(nextVoiceAudioPart(recording,'unavailable'),'');
});
