## Summary

- A guild has a lean (the mean mind of the hero and the titularised members), never saved; it scales the Renommée of dungeons, raids and won battlegrounds and leans the applicants. The renown ceiling reads a person's better Maîtrise. The guild card shows « Orientation » in words with a two-colour bar.
- A battleground won with the hero and 4 titularised members pays 10 Renommée × the JcJ factor; leaving one with those seats costs 3.

Closes #244

## Decisions

- Pay curve: JcE gains × min(1, 1.5 − s), JcJ × min(1, 0.5 + s): full pay up to an even guild, so nothing moves for a guild with no JcJ-minded member.
- Battleground seats: the hero and 4 titularised members, whatever the battleground. A loss costs nothing, as in Classic.
- No cap on the battleground's Renommée; no new stream (same 12 `social` draws for the applicants).
- The ceiling on the better Maîtrise admits fewer people at every rank for every guild (JcE 50 / JcJ 70 is no longer admitted at « Inconnue »): the owner's decided rule, measured below.

## Rejected

- A straight line of the lean, a share of the team as the seat rule, a cost for a lost battleground, a cadence cap on the battleground's pay.

## Measured

Not run in this step (the gate's `guild` and `bg` blocks against the base measure it): `guild.renown.perHour`, `applicantsH`, `invitedContactsH`, `members`, each rank's hour, the new `lean` and `applicantsKept`, and a match's length with its wait and win rate beside the guild dungeons an hour. To be read from the gate's comparison before the owner judges the battleground's rate.
