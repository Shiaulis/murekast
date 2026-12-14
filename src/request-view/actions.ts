import type { RequestViewPart } from './part.js';
import { AssignAction } from '../assignment/assign-action.js';
import { TopicAndPriorityAction } from '../assignment/topic-priority-action.js';
import { ConfirmByHandAction } from '../unconfirmed/confirm-action.js';
import { DeleteAction } from '../unconfirmed/delete-action.js';
import { UnassignAction } from '../unassign/unassign-action.js';
import { UnassignedMark } from '../unassign/unassigned-mark.js';
import { StatusHistory } from '../status-change/history.js';
import { StatusAction } from '../status-change/status-form.js';
import { EmailAccountsReminder } from './email-accounts-reminder.js';

/**
 * What staff do to the request, shown right below its details. Each ticket
 * adds its part in its own file and one line here, for example: confirm by
 * hand and delete, topic, priority and assign, the status picker and
 * the Email & accounts reminder, Unassign and why a New request was unassigned.
 */
export const actionParts: RequestViewPart[] = [
  EmailAccountsReminder,
  UnassignedMark,
  ConfirmByHandAction,
  TopicAndPriorityAction,
  AssignAction,
  StatusAction,
  UnassignAction,
  StatusHistory,
  DeleteAction,
];
