import { useState } from 'react';

export const originalInstrumentChoices = ['Drums', 'Bass guitar', 'Guitar', 'Piano / keys', 'Lead vocal', 'Lead female vocal', 'Lead male vocal', 'Backing vocals', 'Percussion', 'Saxophone', 'Trumpet', 'Trombone', 'Violin', 'Cello', 'Click track'];

export default function OriginalsInstrumentSelect({ value = '', onChange, disabled = false, label = 'Instrument / role' }) {
  const [custom, setCustom] = useState(Boolean(value && !originalInstrumentChoices.includes(value)));
  const customValue = custom || Boolean(value && !originalInstrumentChoices.includes(value));
  return <div className="min-w-0 flex-1"><label className="block text-xs font-medium">{label}<select aria-label={label} value={customValue ? '__custom__' : value} disabled={disabled} onChange={event => { const other = event.target.value === '__custom__'; setCustom(other); onChange(other ? '' : event.target.value); }} className="mt-1 w-full rounded border px-3 py-2 text-sm font-normal"><option value="">Choose instrument / role</option>{originalInstrumentChoices.map(name => <option key={name}>{name}</option>)}<option value="__custom__">Other instrument / role</option></select></label>{customValue && <input aria-label={`Custom ${label.toLowerCase()}`} maxLength={60} value={value} disabled={disabled} onChange={event => onChange(event.target.value)} placeholder="Short role name only" className="mt-2 w-full rounded border px-3 py-2 text-sm" />}</div>;
}
