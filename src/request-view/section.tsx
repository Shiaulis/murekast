import type { RequestViewPart, RequestViewProps } from './part.js';

/**
 * One area of the request view: a heading and its parts, in order. An area
 * with no parts yet is left out of the page.
 */
export function ViewSection(props: { name: string; title: string; parts: RequestViewPart[]; view: RequestViewProps }) {
  if (props.parts.length === 0) return null;
  return (
    <section class={`request-view-section request-view-${props.name}`}>
      <h2>{props.title}</h2>
      {props.parts.map((Part) => (
        <Part {...props.view} />
      ))}
    </section>
  );
}
