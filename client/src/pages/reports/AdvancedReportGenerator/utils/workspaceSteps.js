import { DRAFT_STATUSES } from '../constants.js';
import { actionsFor } from '../reportDeliveryUi.js';

export const STEP_KEYS = ['stepWho', 'stepWhat', 'stepReview'];
export const LAST_STEP = STEP_KEYS.length;

// What stops the teacher from leaving a step, as a translation key.
export const stepBlocker = (step, { studentId, sources = [] } = {}) => {
  if (step === 1 && !studentId) return 'needStudent';
  if (step === 2 && !sources.length) return 'needSource';
  return null;
};

// Steps already passed can be reopened; with a draft every step is reachable.
export const canOpenStep = (target, activeStep, hasDraft) =>
  target !== activeStep && (target < activeStep || hasDraft);

// Which of the two panes a narrow screen shows.
export const compactPane = ({ step, hasPreview, pane }) => {
  if (step < LAST_STEP || !hasPreview) return 'details';
  return pane;
};

/**
 * Everything the single action bar offers, in one place, so no two bars can
 * cover each other. `primary` is the next step of draft > approve > send.
 */
export const barActions = ({ step, hasDraft, status }) => {
  const back = step > 1;
  if (step < LAST_STEP) return { back, primary: 'continue', secondary: [], message: null };
  if (!hasDraft) return { back, primary: 'generate', secondary: [], message: null };

  const actions = actionsFor(status);
  const secondary = [];
  if (actions.canApprove) secondary.push('regenerate');
  if (actions.canReopen) secondary.push('reopen');
  if (actions.canRetryFailed) secondary.push('checkDelivery');
  if (actions.canPrint) secondary.push('print');
  if (actions.canCancel) secondary.push('cancelDraft');

  let primary = null;
  if (actions.canApprove) primary = 'approve';
  else if (actions.canSend) primary = 'send';
  else if (actions.canRetryFailed) primary = 'retryFailed';
  else if (status === DRAFT_STATUSES.UNKNOWN) primary = 'checkDelivery';
  else if (actions.isSent) primary = 'startNew';

  let message = null;
  if (actions.isSent) message = 'sentBanner';
  else if (status === DRAFT_STATUSES.PARTIAL) message = 'partialSentence';
  else if (status === DRAFT_STATUSES.UNKNOWN) message = 'unknownSentence';

  return { back, primary, secondary, message };
};
