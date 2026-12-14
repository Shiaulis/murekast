import type { RequestViewProps } from '../request-view/part.js';
import { priorities } from '../requests/priority.js';
import { priorityText } from '../requests/text.js';
import { topicAndPriorityPath } from './paths.js';
import { text } from './text.js';

/**
 * In the request view's actions, for operators: correct the topic and the
 * priority, on a request in any status.
 */
export function TopicAndPriorityAction({ deps, request, account, lang }: RequestViewProps) {
  if (account.role !== 'operator') return null;
  const t = text[lang];
  return (
    <form method="post" action={topicAndPriorityPath(request)} class="request-action topic-and-priority">
      <div class="field">
        <label for="topic">{t.topic}</label>
        <select id="topic" name="topic">
          {deps.settings.topics.map((topic) => (
            <option value={topic.key} selected={topic.key === request.topic}>
              {topic.name[lang]}
            </option>
          ))}
        </select>
      </div>
      <div class="field">
        <label for="priority">{t.priority}</label>
        <select id="priority" name="priority">
          {priorities.map((priority) => (
            <option value={priority} selected={priority === request.priority}>
              {priorityText[lang][priority].name}
            </option>
          ))}
        </select>
      </div>
      <button type="submit">{t.save}</button>
    </form>
  );
}
