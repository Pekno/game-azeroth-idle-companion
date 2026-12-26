## Summary

- In Feralas, an Alliance hero always takes the Feathermoon ferry between the mainland and the isle, and never swims the channel, whatever the swim would cost. A Horde hero, a ghost and the `dry` routes are unchanged.
- « Either side » is read from the walk grid's dry pockets (`dryPocketAt`, `src/sim/zone/path.ts`): the boat is forced only between the pockets of the two piers.
- A hero already in the water swims to the nearest dry cell first; the walk from the landing pier is dry unless the target stands in water; with no pier or no way to it, the old quicker-of-two rule applies.

Closes #405

## Decisions

- The owner, on the issue: « Alliance: ferry only ».
- A hero already in the water swims to the nearest dry cell, whatever the side, and takes the ferry from there if his target is across (Game Designer, autopilot, #405).
- The ferry is forced only when one end is in one pier's dry pocket and the other end in the other's: stricter than « the dry route is null but the wet one exists », so no grid artefact becomes a gate, and it costs no failed search (Game Designer, autopilot, #405).
- Feralas gets slower for the Alliance and nothing is retuned: the balance references measure, they don't gate (Game Designer, autopilot, #405).
