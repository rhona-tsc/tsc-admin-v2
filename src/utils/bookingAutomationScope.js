import { reviewPlanItems } from './reviewRequestPlan.js';
import { finalDetailsDueISO } from './finalDetailsDueDate.js';
import { normalizeAgent } from '../constants/agents.js';

// Match the sender's booking-specific restrictions before applying general filters.
export function bookingAllowsAutomation(row, number) {
  const n = Number(number);
  if (row.importMetadata?.clientAutomationMode === 'reviews_only') {
    return reviewPlanItems(row).some(item => Number(item.automationNumber) === n);
  }
  // Encore uses its own due-date reminder instead of the direct/agent version.
  if (n === 14 && normalizeAgent(row.agent) === 'Encore') return false;
  return true;
}

export const usesSeparateDetailsReminder = (row, number) =>
  row.importMetadata?.separateEventDetailsReminders === true && [37,38].includes(Number(number));

export function separateDetailsPreview(row, number) {
  const date = new Date(`${finalDetailsDueISO(row)}T12:00:00Z`);
  const day = date.getUTCDate(), lastTwo = day % 100;
  const suffix = lastTwo >= 11 && lastTwo <= 13 ? 'th' : ({1:'st',2:'nd',3:'rd'}[day%10] || 'th');
  const due = `${day}${suffix} of ${date.toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'})}`;
  const today = Number(number) === 38;
  return {
    subject: `Automated Reminder: Event Sheet and Playlists Due ${today?'Today':'Soon'}`,
    body: [
      'Hi {{client_names}},','',
      `Your completed event sheet and playlists are due ${today?'today':`on the ${due}`}. Please check the running order, venue access, contacts and any outstanding details, and add any between-set playlists.`,
      ...(row.importMetadata?.afternoonPerformanceReminder ? [row.importMetadata.afternoonPerformanceReminder] : []),'',
      'Follow This Link to your Event Sheet: {{client_event_sheet_link}}','',
      'If you have already completed these details, thank you, and you can disregard this email.','',
      "Any questions, please don't hesitate to reach out",'',
      'Warmest wishes,','Rhona ✨',
    ].join('\n'),
  };
}
