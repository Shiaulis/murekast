import type { Language } from '../i18n.js';
import { inTallinn } from '../request-view/details.js';
import type { RequestViewProps } from '../request-view/part.js';
import { unassignedMark, type UnassignedMark as Mark } from '../requests/unassign.js';
import { text } from './text.js';

/**
 * Why a request is marked Unassigned: who unassigned it (and who held it,
 * when an operator unassigned someone else's request), or whose account
 * was deactivated, and when. The triage list and the request view show the
 * same line.
 */
export function UnassignedLine(props: { mark: Pick<Mark, 'how' | 'fromName' | 'byName' | 'at'>; lang: Language }) {
  const t = text[props.lang];
  const { how, fromName, byName, at } = props.mark;
  return (
    <>
      <strong class={`unassigned-how unassigned-${how === 'by hand' ? 'by-hand' : 'deactivated'}`}>
        {how === 'deactivated' ? t.deactivated(fromName) : byName ? t.unassignedFrom(byName, fromName) : t.unassignedBy(fromName)}
      </strong>
      <span class="hint">, {t.at(inTallinn(at))}</span>
    </>
  );
}

/**
 * In the request view's actions, on a New request that was unassigned:
 * why. Gone once the request is assigned again.
 */
export async function UnassignedMark({ deps, request, lang }: RequestViewProps) {
  const mark = await unassignedMark(deps.db, request);
  if (!mark) return null;
  return (
    <p class="request-action request-unassigned">
      <UnassignedLine mark={mark} lang={lang} />
    </p>
  );
}
