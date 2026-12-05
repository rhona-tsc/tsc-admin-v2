import { useEffect, useState } from 'react';
import { backendUrl } from '../App';

const empty = { accountName: '', accountType: '', sortCode: '', accountNumber: '', currentPassword: '' };
const fieldClass = 'mt-1 block w-full rounded border px-3 py-2';

export default function MusicianBankDetails({ token }) {
  const [details, setDetails] = useState(empty);
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const endpoint = `${backendUrl}/api/musician/account/bank-details`;

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Could not check your saved bank details.');
        setStatus(await response.json());
      })
      .catch(err => { if (err.name !== 'AbortError') setError(err.message); });
    return () => controller.abort();
  }, [endpoint, token]);

  const update = event => {
    const { name, value } = event.target;
    setDetails(current => ({ ...current, [name]: value }));
    setSaved(false);
  };

  const save = async event => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const response = await fetch(endpoint, {
        method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(details),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not save your bank details.');
      setStatus(data);
      setDetails(empty);
      setSaved(true);
    } catch (err) {
      setError(err.message);
      setDetails(current => ({ ...current, currentPassword: '' }));
    } finally {
      setSaving(false);
    }
  };

  return <section id="bank-details" className="mb-6 rounded-lg border bg-white p-5">
    <h2 className="text-lg font-semibold">Bank details for TSC gigs</h2>
    <p className="mt-1 text-sm text-gray-700">Enter the details of the UK bank account you’d like TSC to pay into.</p>
    {status && <p className="mt-2 text-sm">{status.complete ? `Bank account saved, ending in ${status.ending}. To change it, enter the new details below.` : 'Please add your bank details before your first payment.'}</p>}
    <form onSubmit={save} className="mt-4 space-y-3">
      <fieldset disabled={saving} className="grid gap-3 sm:grid-cols-2">
        <label>Account holder name<input required autoComplete="off" maxLength={150} name="accountName" value={details.accountName} onChange={update} className={fieldClass} /></label>
        <label>Account type<select required name="accountType" value={details.accountType} onChange={update} className={fieldClass}><option value="">Choose account type</option><option value="Personal">Personal</option><option value="Business">Business</option></select></label>
        <label>Sort code<input required autoComplete="off" inputMode="numeric" pattern={String.raw`[0-9]{2}[\- ]?[0-9]{2}[\- ]?[0-9]{2}`} maxLength={8} placeholder="12-34-56" name="sortCode" value={details.sortCode} onChange={update} className={fieldClass} /></label>
        <label>Account number<input required autoComplete="off" inputMode="numeric" pattern="[0-9]{8}" maxLength={8} name="accountNumber" value={details.accountNumber} onChange={update} className={fieldClass} /></label>
        <label>Current TSC password<input required type="password" autoComplete="current-password" name="currentPassword" value={details.currentPassword} onChange={update} className={fieldClass} /></label>
      </fieldset>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {saved && <p role="status" className="text-sm text-green-700">Bank details saved.</p>}
      <button type="submit" disabled={saving} className="rounded bg-black px-4 py-2 text-white disabled:opacity-60">{saving ? 'Saving…' : 'Save bank details'}</button>
    </form>
  </section>;
}
