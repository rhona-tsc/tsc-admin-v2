import test from 'node:test';
import assert from 'node:assert/strict';
import {bookingAllowsAutomation,usesSeparateDetailsReminder,separateDetailsPreview} from './bookingAutomationScope.js';
const row={clientFirstNames:'Test',agent:'Entertainment Nation',importMetadata:{clientAutomationMode:'reviews_only'},reviewRequestPlan:{enabled:true,items:[{automationNumber:3,offsetDays:3},{automationNumber:13,offsetDays:10},{automationNumber:15,offsetDays:17}]}};
test('reviews-only board scope excludes every non-review email even in the complete schedule audit',()=>{
  for(let n=1;n<=44;n++)assert.equal(bookingAllowsAutomation(row,n),[3,13,15].includes(n));
  assert.equal(bookingAllowsAutomation({...row,reviewRequestPlan:{...row.reviewRequestPlan,enabled:false}},3),false);
});
test('Encore has only its dedicated song due-date reminder; other bookings retain standard reminders',()=>{
  assert.equal(bookingAllowsAutomation({agent:'Encore'},14),false);
  assert.equal(bookingAllowsAutomation({agent:'Encore'},36),true);
  assert.equal(bookingAllowsAutomation({agent:'Direct'},14),true);
});
test('separate event-sheet preview matches the sender and preserves the agreed deadline',()=>{
  const booking={importMetadata:{separateEventDetailsReminders:true,clientEventSheetDueDateISO:'2027-05-20'}};
  assert.equal(usesSeparateDetailsReminder(booking,37),true);
  assert.equal(usesSeparateDetailsReminder(booking,10),false);
  assert.equal(separateDetailsPreview(booking,37).subject,'Automated Reminder: Event Sheet and Playlists Due Soon');
  assert.equal(separateDetailsPreview(booking,38).subject,'Automated Reminder: Event Sheet and Playlists Due Today');
  assert.match(separateDetailsPreview(booking,37).body,/on the 20th of May 2027/);
  assert.doesNotMatch(separateDetailsPreview(booking,37).body,/playlist requests|Payment has a separate/);
});
