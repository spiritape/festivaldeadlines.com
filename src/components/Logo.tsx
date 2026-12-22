import { useState } from 'react';
import white from '../data/white-logos.json';
import { initials, type Festival } from '../lib/rules';

/** The festival's own icon, loaded from its own site, over its initials: a site that refuses,
 *  or is slow, leaves the initials showing. */
export default function Logo({ festival: f }: { festival: Festival }) {
  const [state, set] = useState<'wait' | 'ok' | 'bad'>('wait');
  return (
    <span className={white.includes(f.id) ? 'logo white' : 'logo'} aria-hidden="true">
      {state !== 'ok' && initials(f.name)}
      {f.logo && state !== 'bad' && (
        <img
          src={f.logo} alt="" width="44" height="44" loading="lazy" decoding="async"
          referrerPolicy="no-referrer" className={state}
          onLoad={(e) => set(e.currentTarget.naturalWidth > 1 ? 'ok' : 'bad')} onError={() => set('bad')}
          // Before React woke up the image may have loaded or failed already.
          ref={(i) => { if (i?.complete && state === 'wait' && i.currentSrc) set(i.naturalWidth > 1 ? 'ok' : 'bad'); }}
        />
      )}
    </span>
  );
}
