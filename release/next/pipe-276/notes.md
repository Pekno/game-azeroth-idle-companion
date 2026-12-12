## Summary
- The rank's renown ceiling reads the Maîtrise the guild leans to (`admissionMastery`, `guildKind(guildLean(g))`): JcE, JcJ, or the better of the two for a hybrid guild. Recruits, contacts, applicants and the headless invitations share it.

Closes #276

## Decisions
- Option 2 of the issue (the owner, 2026-12-12).
- `guildKind`'s edges (1/3, 2/3) instead of the spec's 0.4 / 0.6.
- A guild with no member past trial reads the hero's own lean from the start (the owner's feedback).

## Rejected
- Option 3, the JcE Maîtrise alone: it undoes the owner's 4 Dec words on renown giving access to PvP-minded members.
- Inline 0.4 / 0.6 edges.
- « The better of the two until a member is past trial » for a new guild.

## Measured
Left to the gate's `guild` block against main and the cut's report; not run here.
