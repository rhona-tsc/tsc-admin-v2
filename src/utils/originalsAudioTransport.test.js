import test from 'node:test';
import assert from 'node:assert/strict';
import { OriginalsAudioTransport } from './originalsAudioTransport.js';
function context() {
  const sources = [], gains = [];
  const parameter = () => ({ calls: [], setValueAtTime(...args) { this.calls.push(args); } });
  return { currentTime: 10, destination: {}, sources, gains,
    async decodeAudioData(bytes) { return { duration: bytes.duration, length: bytes.duration * 44100, numberOfChannels: 1 }; },
    createBufferSource() { const source = { starts: [], connect() {}, disconnect() {}, start(...args) { this.starts.push(args); }, stop() { this.stopped = true; } }; sources.push(source); return source; },
    createGain() { const gain = { gain: parameter(), connect() {}, disconnect() {} }; gains.push(gain); return gain; }, async close() {} };
}
test('slow files finish loading before any playback; all sources start at exactly the same audio time and offset', async () => {
  const clock = context(), engine = new OriginalsAudioTransport(clock), tracks = [{ _id:'guide' },{ _id:'DI' }];
  let resolve; const slow = new Promise(done => resolve = done);
  const prepared = engine.prepare(tracks, async track => track._id === 'DI' ? slow : { duration:200 });
  await new Promise(done => setImmediate(done)); assert.equal(clock.sources.length, 0);
  assert.throws(() => engine.play(tracks, {}, 42), /still loading/); assert.equal(clock.sources.length, 0);
  resolve({duration:199}); await prepared; engine.play(tracks, {},42);
  assert.deepEqual(clock.sources.map(source => source.starts), [[[10.08,42]],[[10.08,42]]]);
  clock.currentTime = 150.08; assert.equal(engine.position,182);
  engine.pause(); assert.ok(clock.sources.every(source => source.stopped));
  engine.play(tracks,{},engine.position); assert.deepEqual(clock.sources.slice(2).map(source => source.starts[0]),[[150.16000000000003,182],[150.16000000000003,182]]);
});
test('range boundaries use scheduled audio gates; levels and solo never seek or recreate a source', async()=>{
  const clock=context(),engine=new OriginalsAudioTransport(clock),tracks=[{_id:'one',playbackRanges:[{startSeconds:2,endSeconds:5},{startSeconds:4,endSeconds:7}]},{_id:'two'}];
  await engine.prepare(tracks,async()=>({duration:10}));engine.play(tracks,{},3);
  const gates=clock.gains[1].gain.calls;
  assert.deepEqual(gates.map(call=>call[0]),[0,1,0]);
  for(const [index,expected] of [10.08,10.08,14.08].entries())assert.ok(Math.abs(gates[index][1]-expected)<1e-9);
  const starts=clock.sources.map(source=>source.starts);
  engine.setMix(tracks,{one:{solo:true,volume:0.5},two:{volume:1}});
  assert.deepEqual(clock.gains[0].gain.calls.at(-1),[0.5,10]);assert.deepEqual(clock.gains[2].gain.calls.at(-1),[0,10]);
  assert.equal(clock.sources.length,2);assert.deepEqual(clock.sources.map(source=>source.starts),starts);
});
test('a failed decode never starts a partial mix and abort releases the loading path',async()=>{
  const clock=context(),engine=new OriginalsAudioTransport(clock);clock.decodeAudioData=async()=>{throw Error('decode failed');};
  await assert.rejects(engine.prepare([{_id:'bad'}],async()=>new ArrayBuffer(1)),/decode failed/);assert.equal(clock.sources.length,0);
  const signal=new AbortController();signal.abort();await assert.rejects(engine.prepare([{_id:'bad'}],async()=>({duration:1}),signal.signal),{name:'AbortError'});
});
