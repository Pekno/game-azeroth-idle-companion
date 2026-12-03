## Summary

- `resetSave()` in `save/storage.ts` erases the current key and every legacy key (one-tab rule respected).
- The character select gets a menu (Escape or a « Menu » button) with « Réinitialiser la sauvegarde », behind a typed SUPPRIMER; afterwards the creation screen shows as on a first visit.
- Unit test (no key read back, legacy included) and an e2e test in `logout.spec.ts`.

Closes #215

## Decisions

- Escape is a stack on the select: an open dialog closes first, then the menu, and with nothing open it opens the menu. It never goes back to the login; « Retour » stays a button. The mock's inner « Retour » is « Fermer » to avoid the collision.
- A visible « Menu » button (`#csMenu`) opens the same menu, so nothing hides behind a key.
- One term, « Réinitialiser la sauvegarde », and the word SUPPRIMER, the same as the hero deletion.
- The owner, 2026-12-03: « have under the escape menu to reset your whole save ? guild, character ect.. this escape menu would be only available when disconnected on the character selector ».

## Rejected

- Removing only `SAVE_KEY`: the loader falls back to the legacy keys and would bring an old save back.
