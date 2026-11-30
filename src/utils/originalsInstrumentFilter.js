// Project role names may include a long performance brief. Only the instrument
// heading belongs in the directory filter; keep the full role on invitations.
export function originalRoleInstrumentFilter(value = '') {
  const heading = String(value || '').trim().split(/\s+[–—-]\s+|:\s+/u)[0].trim();
  const key = heading.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  if (/^(?:bass(?: guitar)?|bassist|electric bass)$/.test(key)) return 'Bass';
  if (/^(?:(?:acoustic|electric|lead|rhythm) )?guitars?(?:ist)?$/.test(key)) return 'Guitar';
  if (/^(?:keys|keyboards?|keyboardist|piano|pianist|keys\s*\/\s*piano|piano\s*\/\s*keys)$/.test(key)) return 'Keys';
  if (/^(?:drums?|drummer|drum kit)$/.test(key)) return 'Drums';
  if (/^(?:percussion|percussionist|cajon)$/.test(key)) return 'Percussion';
  if (/^(?:sax|saxophone|saxophonist)$/.test(key)) return 'Saxophone';
  if (/^(?:trumpet|trumpeter)$/.test(key)) return 'Trumpet';
  if (/^(?:trombone|trombonist)$/.test(key)) return 'Trombone';
  if (/^(?:violin|violinist)$/.test(key)) return 'Violin';
  if (/\b(?:vocals?|vocalists?|singers?)\b/.test(key)) return 'Vocal';
  // Production and click roles have no reliable instrument tag to search by.
  if (/^(?:mix|mixing|mix producer|master|mastering|mastering engineer|click(?: track)?|metronome)$/.test(key)) return '';
  return heading.length <= 80 ? heading : '';
}
