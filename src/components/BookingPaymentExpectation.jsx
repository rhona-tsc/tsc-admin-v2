import { useState } from 'react';

const blank = { source: 'client', from: '', by: '', note: '' };
const fieldClass = 'mt-1 block rounded border p-2';

export default function BookingPaymentExpectation({ bookings, save }) {
  const [bookingId, setBookingId] = useState('');
  const [details, setDetails] = useState(blank);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const selectBooking = event => {
    const { value } = event.target;
    const saved = bookings.find(row => row._id === value)?.paymentExpectation;
    setBookingId(value);
    setDetails({ ...blank, ...saved });
    setFeedback(null);
  };

  const update = event => {
    const { name, value } = event.target;
    setDetails(current => ({ ...current, [name]: value }));
    setFeedback(null);
  };

  const submit = async event => {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await save(bookingId, details);
      setFeedback({ text: 'Payment expectation saved.' });
    } catch (error) {
      setFeedback({ error: true, text: error.message });
    } finally {
      setSaving(false);
    }
  };

  return <details className="mb-4 rounded border p-3">
    <summary className="cursor-pointer font-medium">Record when the client or agent expects to pay</summary>
    <p className="mt-2 text-sm">The band’s payment update will show the expected date or range. The invoice deadline stays as agreed.</p>
    <form onSubmit={submit} className="mt-3 space-y-3 text-sm">
      <fieldset disabled={saving} className="grid gap-3 sm:grid-cols-2">
        <label>Booking<select required value={bookingId} onChange={selectBooking} className={fieldClass}>
          <option value="">Choose booking</option>
          {bookings.map(row => <option key={row._id} value={row._id}>{[row.clientName, row.eventDate, row.bookingRef].filter(Boolean).join(' · ')}</option>)}
        </select></label>
        <label>Who gave the update<select name="source" value={details.source} onChange={update} className={fieldClass}><option value="client">Client</option><option value="agent">Agent</option></select></label>
        <label>Earliest expected date (optional)<input type="date" name="from" value={details.from} max={details.by || undefined} onChange={update} className={fieldClass} /></label>
        <label>Expected by<input type="date" name="by" required value={details.by} min={details.from || undefined} onChange={update} className={fieldClass} /></label>
        <label className="sm:col-span-2">Internal note (optional)<textarea name="note" maxLength={1200} value={details.note} onChange={update} rows={3} className={`${fieldClass} w-full`} /></label>
      </fieldset>
      <button disabled={saving || !bookingId} type="submit" className="rounded border px-3 py-2 disabled:opacity-50">Save expected payment date</button>
      {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
    </form>
  </details>;
}
