// Every source is decoded before playback, then scheduled against the SAME
// AudioContext time. No independent media clocks or periodic seeking corrections.
export class OriginalsAudioTransport {
  constructor(context) {
    this.context = context;
    this.buffers = new Map(); this.nodes = new Map();
    this.offset = 0; this.startedAt = 0; this.playing = false;
    this.closed = false; this.bytes = 0;
  }
  get duration() { return Math.max(0, ...[...this.buffers.values()].map(buffer => buffer.duration)); }
  get position() { return this.playing ? Math.min(this.duration, this.offset + Math.max(0, this.context.currentTime - this.startedAt)) : this.offset; }
  async prepare(tracks, loadAudio, signal, onProgress) {
    for (let index = 0; index < tracks.length; index++) {
      const track = tracks[index], id = String(track._id);
      if (this.buffers.has(id)) continue;
      signal?.throwIfAborted();
      onProgress?.(`Loading audio ${index + 1} of ${tracks.length}…`);
      const bytes = await loadAudio(track, signal);
      signal?.throwIfAborted();
      const buffer = await this.context.decodeAudioData(bytes);
      signal?.throwIfAborted();
      if (this.closed) throw new Error('Player closed');
      const memory = buffer.length * buffer.numberOfChannels * 4;
      if (this.bytes + memory > 384 * 1024 * 1024) throw new Error('These files are too large to play together in this browser. Select fewer parts or use the stereo listening mix.');
      this.bytes += memory; this.buffers.set(id, buffer);
    }
  }
  pause() {
    this.offset = this.position; this.playing = false;
    for (const { source, gain, gate } of this.nodes.values()) { source.stop(); source.disconnect(); gain.disconnect(); gate.disconnect(); }
    this.nodes.clear();
    return this.offset;
  }
  play(tracks, mix, position = this.offset) {
    this.pause();
    this.offset = Math.max(0, position);
    const start = this.context.currentTime + 0.08;
    // Check readiness before scheduling even the first source.
    for (const track of tracks) if (!this.buffers.has(String(track._id))) throw new Error('The selected audio is still loading.');
    try {
      for (const track of tracks) {
        const buffer = this.buffers.get(String(track._id));
        if (this.offset >= buffer.duration) continue;
        const source = this.context.createBufferSource(), gain = this.context.createGain(), gate = this.context.createGain();
        source.buffer = buffer; source.connect(gain); gain.connect(gate); gate.connect(this.context.destination);
        // Approved sections are scheduled on the audio clock too, so background
        // tab throttling cannot leak audio outside the approved ranges.
        gate.gain.setValueAtTime(track.playbackRanges ? 0 : 1, start);
        if (track.playbackRanges) {
          const ranges = track.playbackRanges.map(range => [Math.max(this.offset, range.startSeconds), Math.min(buffer.duration, range.endSeconds)]).filter(([a,b]) => b > a).sort((a,b) => a[0]-b[0]);
          const merged = [];
          for (const range of ranges) { const previous = merged.at(-1); if (previous && range[0] <= previous[1]) previous[1] = Math.max(previous[1], range[1]); else merged.push([...range]); }
          for (const [a,b] of merged) { gate.gain.setValueAtTime(1, start + a - this.offset); gate.gain.setValueAtTime(0, start + b - this.offset); }
        }
        this.nodes.set(String(track._id), { source, gain, gate });
        source.start(start, this.offset);
      }
      this.startedAt = start; this.playing = true;
      this.setMix(tracks, mix);
    } catch (error) { this.pause(); throw error; }
  }
  setMix(tracks, mix) {
    const solo = tracks.some(track => mix[track._id]?.solo);
    for (const track of tracks) {
      const node = this.nodes.get(String(track._id)); if (!node) continue;
      const controls = mix[track._id] || {};
      node.gain.gain.setValueAtTime(controls.muted || (solo && !controls.solo) ? 0 : controls.volume ?? 1, this.context.currentTime);
    }
  }
  close() { this.pause(); this.closed = true; this.buffers.clear(); this.bytes = 0; return this.context.close(); }
}
