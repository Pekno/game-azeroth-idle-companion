import { CONFIG } from '../../sim/config.ts';
import type { Content } from '../../content/types.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { strList } from './shared.ts';

/* The wishlist. */

/** The wishlist: item ids, once each, the content's own when it is given, CONFIG.wishlist.max at most. */
export function wishes(raw: unknown, content?: Content): string[] {
  const ids = strList(raw).filter((id, i, all) => id.length > 0 && all.indexOf(id) === i);
  return (content ? ids.filter((id) => !!content.items[id]) : ids).slice(0, CONFIG.wishlist.max);
}

export const sanitizeWishlist = ({ o, content }: Ctx): Pick<SaveV4, 'wishlist'> => ({ wishlist: wishes(o.wishlist, content) });
