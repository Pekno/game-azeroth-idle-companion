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
Base: `b65f19ce` (main). Branch: this one, rebased on it. Block `guild`, 12 seeds, default flags; 48 of 55 metrics identical. The column « before #244 » is #274's run (`ae9b752`).

| Metric | Before #244 | Main | Branch | Beyond noise |
|---|---|---|---|---|
| `guild.economy.recruits` (sd 1.7 / 2.0) | 4.50 | 3.00 | 3.75 | no |
| `guild.min.recruits` (sd 0.8 / 1.1) | 1.25 | 0.75 | 1.25 | no |
| `guild.renown.invitedContactsH` (sd 0.7 / 0.8) | 1.69 | 1.31 | 1.44 | no |
| `guild.renown.lean` (sd 0.20 / 0.13) | – | 0.49 | 0.55 | no |

The three recruiting measures rise together, about half of the way back to what they were before #244; each alone is inside the seeds' noise. The recovery is partial because the block's heroes are not all JcE (a mean lean of 0.5): a hybrid hero's guild still reads the better of the two, as decided.
The block's guilds earn no Renommée in their 3 hours (`guild.renown.perHour` 0 on every run), so it shows nothing of the pay curve.

Built by the pipeline, then landed by a session: the build stage blocked twice on its second step, already done by the first run (#343).
