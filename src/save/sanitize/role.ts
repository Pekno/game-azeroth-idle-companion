import { classRoles, soloStyle } from '../../sim/hero.ts';
import { ROLES } from '../../sim/types.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { num, oneOf, str } from './shared.ts';

/* The solo role and the respecs. */



export const sanitizeRole = ({ o, d, content }: Ctx): Pick<SaveV4, 'role' | 'respecs'> => ({
  role: oneOf(o.role, ROLES, content ? soloStyle(classRoles(content, str(o.cls, d.cls))) : d.role),
  respecs: Math.round(num(o.respecs, 0, 0, 1e6)),
});
