## Summary

Closes #419

- The queue's eye and pill get a hover tooltip, a right-click menu in the unit menu's look (« Quitter la file » per queue, « Annuler ») and a left click that opens the finder.
- `unit-menu.ts` gets a shared `openMenu` (kinds `unit` / `queue`, an anchor); the custom `#qp` box and `ui.qpOpen` are removed.
- New `queue-eye` e2e spec; scope maps the queue files to it.

## Decisions

- Left click opens the finder on the « Champs de bataille » tab when only a battleground is queued, « Donjons » otherwise (Game Designer, autopilot, #419).
- One queue up: the plain « Quitter la file »; the queue's name is added only when both are queued (Game Designer, autopilot, #419).
- The wait is shown only on hover, as on the client's eye; the pill keeps the counters and the battleground's name (Game Designer, autopilot, #419).
- A last tooltip line « Clic droit : quitter la file » hints the gesture.
- `#unitMenu` is `min-width:150px; width:max-content`: the named lines do not fit 150 px, a person's menu stays 150 px.

## Open

- Should the wait also show on the pill? A small follow-up if the owner wants it after his playtest.
