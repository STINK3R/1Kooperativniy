import { useState } from 'react';

/** A member's RefSale picture (one for every RefSale project), or what is
 *  given instead: their initials. A picture that does not load gives way too. */
export default function Avatar({ url, className, children }: { url?: string | null; className: string; children: React.ReactNode }) {
  const [broken, setBroken] = useState('');
  if (!url || broken === url) return <span className={className}>{children}</span>;
  return <img src={url} alt="" loading="lazy" onError={() => setBroken(url)} className={`${className} object-cover`} />;
}
