// Mandatory fields before a bid's quote can be submitted ("Send & Mark Bid Submitted"): the API checks the same.
import { QUOTE_ATTR } from './quoteEmail';
import { isComplete } from './specs';

/**
 * What still stops the bid from being submitted, as messages for a checklist ([] = it can be submitted).
 * `bodyHtml` is the email being sent; it must hold the quote from the Specs tab.
 */
export const submissionIssues = ({ bid, savedSpecs, specsDirty = false, bodyHtml }) => {
  const issues = [];
  if (!bid.assignedTo) issues.push('Assign the bid to a team member.');
  if (!bid.studyType) issues.push('Select the Study Type on the Specs tab.');
  if (specsDirty) issues.push('Save the changes on the Specs tab.');
  if (!savedSpecs || !isComplete(savedSpecs)) {
    issues.push('Complete the essential specs: every target group needs LOI, IR, at least one market, and N and CPI for each market, plus devices and currency.');
  }
  if (bodyHtml !== undefined && !String(bodyHtml).includes(QUOTE_ATTR)) issues.push('Insert the quote from Specs into the email.');
  return issues;
};
