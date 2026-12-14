import type { Child } from 'hono/jsx';
import type { AppDeps } from '../app.js';
import type { Language } from '../i18n.js';

/** What every section of the triage list gets. Each section loads its own requests. */
export interface TriageSectionProps {
  deps: AppDeps;
  lang: Language;
}

/** One section of the triage list, in its own file. */
export type TriageSection = (props: TriageSectionProps) => Child | Promise<Child>;
