import type { JSX } from 'hono/jsx/jsx-runtime';
import type { Priority } from '../requests/priority.js';

/**
 * The request form's icons: simple line drawings, drawn in the page so
 * nothing is loaded from outside. They take the text colour. A topic the
 * app has no drawing for (one set in a deployment's TOPICS) gets the
 * "other" one.
 */
function Icon(props: { class?: string; children: unknown }) {
  return (
    <svg class={props.class ? `icon ${props.class}` : 'icon'} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {props.children}
    </svg>
  );
}

const topicIcons: Record<string, () => JSX.Element> = {
  'email-accounts': () => (
    <Icon>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 7l9 6 9-6" />
    </Icon>
  ),
  software: () => (
    <Icon>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18M7 6.5h.01M10 6.5h.01" />
    </Icon>
  ),
  website: () => (
    <Icon>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
    </Icon>
  ),
  'idea-feedback': () => (
    <Icon>
      <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
    </Icon>
  ),
  other: () => (
    <Icon>
      <circle cx="6" cy="12" r="1.2" />
      <circle cx="12" cy="12" r="1.2" />
      <circle cx="18" cy="12" r="1.2" />
    </Icon>
  ),
};

export function TopicIcon(props: { topic: string }) {
  return (topicIcons[props.topic] ?? topicIcons['other']!)();
}

/**
 * Chevrons, in the priority's colour: three lit for urgent, two for major,
 * one for normal (stored as `minor`). The count shows the level without colour.
 */
const lit: Record<Priority, number> = { urgent: 3, major: 2, minor: 1 };

export function PriorityIcon(props: { priority: Priority }) {
  // From the bottom up, so the lowest chevron is lit first.
  const chevrons = ['M6 20l6-5 6 5', 'M6 14l6-5 6 5', 'M6 8l6-5 6 5'];
  return (
    <Icon class={`icon-${props.priority}`}>
      {chevrons.map((d, i) => (
        <path d={d} class={i < lit[props.priority] ? undefined : 'icon-dim'} />
      ))}
    </Icon>
  );
}
