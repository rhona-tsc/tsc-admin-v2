import { formatOriginalsDeadline } from '../utils/originalsDeadlines';

const publicSite = (import.meta.env.VITE_PUBLIC_SITE_URL || 'https://thesupremecollective.co.uk').replace(/\/+$/, '');
const labels = { advance: 'Advance place reserved', awaiting_agreement: 'Awaiting current agreement · no place held', recording: 'Recording', submitted: 'Submitted — awaiting review' };

export default function OriginalsReservedPlaces({ places = [] }) {
  if (!places.length) return null;
  return <div className="mt-3 rounded border border-white/25 bg-black/20 p-3" aria-label="Reserved places — owner view"><p className="text-xs font-semibold">Reserved places · owner view</p><ul className="mt-2 space-y-2">{places.map((place, index) => {
    const credit = place.credit || {}, name = credit.displayName || 'Anonymous';
    const profile = !credit.anonymous && /^\/musician\/[^/]+$/.test(credit.profilePath || '') ? credit.profilePath : null;
    return <li key={index} className="text-xs"><span className="font-medium">{profile ? <a href={`${publicSite}${profile}`} target="_blank" rel="noopener noreferrer" className="underline">{name}</a> : name}</span><span className="block">{labels[place.status] || 'Place reserved'}{place.expectedBy ? ` · due ${formatOriginalsDeadline(place.expectedBy)}` : ''}</span></li>;
  })}</ul><p className="mt-2 text-[11px] opacity-80">Visible only to the project owner and TSC.</p></div>;
}
