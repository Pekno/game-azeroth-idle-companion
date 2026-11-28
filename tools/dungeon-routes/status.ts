import { readFileSync } from 'node:fs';
import { readRoutes, routeStatus } from './store.ts';

/*
 * `npm run dungeon-routes -- status`: which dungeons and raids of the world have an authored route (an entry of
 * tools/import-cmangos/routes.json) and which are not drawn yet: what is left to draw before the branch merges.
 */

const world = JSON.parse(readFileSync('src/content/world.json', 'utf8')) as { dungeons: Array<{ id: string; name: string }>; raids: Array<{ id: string; name: string }> };
const routes = readRoutes('tools/import-cmangos/routes.json');
const { authored, automatic } = routeStatus(world, routes);
const name = (id: string) => [...world.dungeons, ...world.raids].find((d) => d.id === id)?.name ?? id;
const total = authored.length + automatic.length;
console.log(`${authored.length} of ${total} instances authored.`);
if (automatic.length) console.log(`Not drawn yet (${automatic.length}):\n${automatic.map((id) => `  ${id}  ${name(id)}`).join('\n')}`);
const stale = Object.keys(routes).filter((id) => !authored.includes(id));
if (stale.length) console.log(`routes.json names instances the world lacks: ${stale.join(', ')}`);
process.exit(automatic.length ? 1 : 0);
