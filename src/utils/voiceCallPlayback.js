export function initialVoiceAudioPart(recording, search = '') {
  const wanted = new URLSearchParams(search).get('answer');
  return recording?.parts?.find(part => part.key === wanted)?.key || recording?.parts?.[0]?.key || '';
}
export function nextVoiceAudioPart(recording, current) {
  const index = recording?.parts?.findIndex(part => part.key === current) ?? -1;
  return index >= 0 ? recording.parts[index + 1]?.key || '' : '';
}
