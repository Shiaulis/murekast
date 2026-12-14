# Murekast

A helpdesk where the people an organisation serves send requests for help or ideas, an operator routes each one to a handler, and the handler works on it and writes back.

## People

**Requester**:
A person who sends a request to the organisation. Who that is depends on the organisation. Has no account.
_Avoid_: user, customer, client

**Operator**:
The person who reads new requests and assigns each one to a handler. A role, not a person.
_Avoid_: admin, dispatcher, triager

**Handler**:
The person a request is assigned to, who works on it and replies to the requester. One person can be both operator and handler.
_Avoid_: agent, support, assignee

## Requests

**Request**:
One problem, question, idea or piece of feedback sent in by a requester.
_Avoid_: ticket, issue, case, mure

**Topic**:
What a request is about, picked by the requester from a short list and correctable by the operator (for example Website, or Idea or feedback).
_Avoid_: category, type

**Priority**:
How much a request matters: Urgent, Major or Normal (stored as `minor`). Picked by the requester, correctable by the operator.
_Avoid_: urgency, severity

**Message**:
Anything the handler or the requester writes on a request. Both of them can see it.
_Avoid_: reply, response, comment

**Reply address**:
The Reply-To of an email about a request when replying by email is on: unique to that request and the person it was sent to, and impossible to guess. A reply to it becomes a message on the request. Emails that come to it and are not accepted are **unposted**: shown to the operator with the reason, never added to the conversation.
_Avoid_: inbox, reply-to token

**Note**:
An internal comment on a request that only the handler and operator see.
_Avoid_: comment, internal reply

**Mention**:
Telling one or more staff members about a note, by email, so they can open the request and answer with a note. Picked from a "Let them know" list under the note form. A handler who is mentioned may open that request and add notes, even when it isn't theirs.
_Avoid_: tag, ping, notify

**Suspected spam**:
A request the form's own checks marked as likely sent by a bot: its hidden field was filled in, one internet address sent more than about 5 within an hour, or it was sent within 3 seconds of opening the form. It gets no confirmation email and waits, marked, in the Unconfirmed section until an operator confirms or deletes it. A mark, not a status.
_Avoid_: junk, blocked, spam status

**Held**:
A request whose confirmation email a guard held back: suspected spam, an earlier request from the same address still waiting to be confirmed, or the day's confirmation emails used up (the daily cap). It is kept as Unconfirmed and waits in the Unconfirmed section, marked with the guard, until an operator confirms or deletes it. Nothing is dropped. A mark, not a status.
_Avoid_: blocked, rejected, dropped

**Unassigned**:
A request taken off whoever held it and put back on the triage list, New again with no handler. Its handler unassigns it when it isn't theirs; an operator can unassign any request that is not Done, whoever holds it, for example one assigned to the wrong handler; and the app unassigns every open request of an account that is deactivated. No reason is asked for: whoever wants to say why writes a note. The triage list marks it Unassigned, with who unassigned it (and who held it, when that was someone else) or whose account was deactivated, until it is assigned again, and every other operator gets an email. A mark, not a status.
_Avoid_: sent back, returned, rejected, bounced, declined, reassigned

## Statuses

**Unconfirmed**:
Sent in, but the requester has not yet clicked the confirmation link in their email. Only operators see it.

**New**:
Confirmed and not yet assigned. Only the operator sees it.

**To do**:
Assigned to a handler and not started.

**In progress**:
The handler is working on it.

**Waiting**:
Blocked on the requester or someone outside.

**Done**:
Closed for any reason, including won't fix, with a note saying why.
_Avoid_: closed, resolved

## Views

**Board**:
A handler's view of the requests assigned to them, grouped by status, showing how many days each has waited.
_Avoid_: list, inbox, queue, dashboard

**Request page**:
The requester's private page for one request, opened by a secret link in each email, showing its status and messages.
_Avoid_: ticket page, portal

**Triage list**:
The operator's view of Unconfirmed and New requests, including those that were unassigned.
_Avoid_: inbox, backlog
