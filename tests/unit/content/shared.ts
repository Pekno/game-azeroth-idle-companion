import { cloneContent } from '../helpers/content.ts';

/*
 * The content: the base (src/content/base.json: classes, races, names, barks, item bases) and the world
 * (src/content/world.json: the CMaNGOS import), put together by buildContent and validated by validateContent. The
 * validator's tests break a deep copy of it (cloneContent).
 */

export type Loose = Record<string, any>;
export const loose = (): Loose => cloneContent() as unknown as Loose;
export const zoneIndex = (p: Loose, id: string): number => (p.zones as Array<{ id: string }>).findIndex((z) => z.id === id);
