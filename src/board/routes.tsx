import { sql } from 'kysely';
import { Hono } from 'hono';
import type { Account } from '../accounts/accounts.js';
import { requireStaff, type StaffEnv } from '../accounts/guard.js';
import '../accounts/tables.js';
import type { AppDeps, AppEnv } from '../app.js';
import { Layout } from '../layout/layout.js';
import { requestViewPath } from '../request-view/path.js';
import { daysWaited } from '../requests/days-waited.js';
import { assignedStatuses } from '../requests/lifecycle.js';
import { priorities } from '../requests/priority.js';
import { priorityText, statusText } from '../requests/text.js';
import '../requests/tables.js';
import { text } from './text.js';

/** Where the board is. */
export const boardPath = '/board';

/**
 * The board, `/board`: assigned requests grouped by status (To do, In
 * progress, Waiting, Done), each group sorted by priority and then by how
 * long the request has waited. A handler sees only the requests assigned to
 * them; an operator sees every assigned request, with its handler's name.
 * Unconfirmed and New requests are never here: they are in the triage list.
 */
export function boardRoutes(deps: AppDeps): Hono<AppEnv> {
  const staff = new Hono<StaffEnv>();

  staff.get(boardPath, requireStaff(deps), async (c) => {
    const lang = c.var.lang;
    const t = text[lang];
    const account = c.var.account;
    const seesAll = account.role === 'operator';
    const now = deps.clock.now();
    const requests = await requestsOnBoard(deps, account);

    return c.html(
      <Layout c={c} title={t.title}>
        <h1>{t.title}</h1>
        <p class="hint">{seesAll ? t.introOperator : t.introHandler}</p>
        <div class="board">
          {assignedStatuses.map((status) => {
            const group = requests.filter((request) => request.status === status);
            return (
              <section class="board-group" id={status} aria-labelledby={`${status}-title`}>
                <h2 id={`${status}-title`}>
                  {statusText[lang][status]} <span class="board-count">{group.length}</span>
                </h2>
                {group.length === 0 ? (
                  <p class="hint board-empty">{t.empty}</p>
                ) : (
                  <ul class="board-list">
                    {group.map((request) => (
                      <li class="board-card">
                        <a href={requestViewPath(request)}>{request.requester_name}</a>
                        <span class={`priority priority-${request.priority}`}>
                          {priorityText[lang][request.priority].name}
                        </span>
                        <span class="board-topic">
                          {deps.settings.topics.find((each) => each.key === request.topic)?.name[lang] ?? request.topic}
                        </span>
                        <span class="board-waited">{t.waited(daysWaited(request.confirmed_at ?? now, now))}</span>
                        {seesAll && <span class="board-handler">{t.handler(request.handler_name)}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      </Layout>,
    );
  });

  const routes = new Hono<AppEnv>();
  routes.route('/', staff);
  return routes;
}

/**
 * The requests an account sees on the board, already in the order of a
 * group: by priority (Urgent first), then the one that has waited longest.
 */
async function requestsOnBoard({ db }: Pick<AppDeps, 'db'>, account: Pick<Account, 'id' | 'role'>) {
  let query = db
    .selectFrom('requests')
    .innerJoin('accounts', 'accounts.id', 'requests.handler_id')
    .select([
      'requests.id',
      'requests.requester_name',
      'requests.topic',
      'requests.priority',
      'requests.status',
      'requests.confirmed_at',
      'accounts.display_name as handler_name',
    ])
    .where('requests.status', 'in', [...assignedStatuses]);
  if (account.role !== 'operator') query = query.where('requests.handler_id', '=', account.id);
  return query
    .orderBy(sql`array_position(${[...priorities]}::text[], requests.priority)`)
    .orderBy('requests.confirmed_at')
    .orderBy('requests.id')
    .execute();
}
