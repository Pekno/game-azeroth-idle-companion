# The client's pictures: display

Part of the world and the client's pictures docs (docs/content.md).

- **Display:**
  - `itemIcon(item)` shows a world item's own icon, by its id;
    an item with no id (a procedural one) one of its kind's pool (each kind's: the icons its world items use, so `bag` has 26 `inv_misc_bag_*` and box icons, borrowed by no one) picked by a hash of its name (`itemIconName` in `client.ts`, pure), so the choice is stable without a save change (a kind no world item has borrows another's pool: `cloth` takes `junk`'s, since the world's cloth is junk; `borrow` in `tools/lib/item-icons.ts`);
    an id with no icon throws.
    An id the world doesn't know stops at the sim's boundary: `createPlayer` (the bag, the paper doll) and `lootFromSave` keep such an item without it (`worldItem` in `player.ts`).
  - `classIcon(cls)` (creation medallions, `classMedal`), `raceFace(race, gender)` (the race face for that gender, the creation screen's race buttons; a character's own portrait is cut from their sprite, `heroFace`), `crest()` / `factionIcon()` (the sides'), `uiIcon()` and `spellIcon(spell)` (by `SpellDef.icon`, the client's icon name: the action bar, the creation sheet; `restIcon()` is « Manger et boire »'s) are the client's pictures;
    `uiIcon()` falls back to one of `drawn.ts`'s nine bitmaps (shown nowhere) for an id the client's `ui` lacks, and throws for an id neither has.
  - A dimmed UI icon (`uiOff`: `tankOff`, `healOff`, `dpsOff`, an unchecked or impossible role) is its base's picture in slate greys (`greyed()` in `assets/index.ts`).
    Roles use their own icon ids (`RL` in `ui/kit.ts`; objectives have their own `obj*` ids); the finder's role buttons draw the client's 16-px icons at 32 px.
  - `initMenuBar` (`ui/menubar.ts`) builds the main menu bar from its pictures (`actionBar`, `xpBar`, `microBar`, `bagStrip`, `micro:<id>`, `endcap`), laid out from their sizes at 3 screen px per pixel (`FRAME_K`, `at()` and `frameImg()` live in `ui/kit.ts`):
    - **Layout:** the action bar, the micro panel and the bag strip side by side, centred at the bottom (552 + 273 + 180 = 1,005 px), the XP bar over all three.
      The gryphon stands in front of each end, its chest against the action bar and its head over the XP bar's end, the right one mirrored.
    - **Action bar:** the spells and « Manger et boire » in slots 1-10; 11-12 stay empty (keys `-` and `=`).
      The page arrows and « 1 » are decoration.
      The cooldown is a radial sweep (`@property --cd`).
    - **Micro menu:** ten buttons (`MICRO`) with the hero's face in the character one; Talents, Main Menu and Help are the client's `ui-microbutton-talents|mainmenu|help-up.png` (`micro:wTalent`, `micro:menu`, `micro:wHelp`); the disabled Talents texture (`micro:talentsOff`) went with the window.
      They light up on hover and sink while their window is open.
      No hotkey letters; the tooltip has them.
      **Bag strip:** the backpack and four bag wells (`bagStrip`, the backpack's icon from `backpack`); the old `micro:wBag` is gone.
      Details: docs/ui.md.
    - **XP bar:** the text (« XP : 8 225 / 23 200 ») shows on hover.
    - **Room above:** `--hud-bottom` (the bar's height, on `#screen`) moves the speed line, the loot rolls and the bag window up, and `chatFloor()` lifts the chat.
      `--xp-right` and `--xp-w` (the XP bar's right end and width) place the outing bar over the XP bar's right half;
      while it shows, `--trip-up` (its height, a `:has` rule in `styles/main/outing/outing.css`) lifts the bag, the purse and the durability figure above it, and « lecture » sits over the speed buttons, not beside them.
  - The quest log (`renderQuestLog(app, el)`, `framedHTML` in `ui/quests.ts`) is the `questLog` frame (`.win.qframed`, right of the hero's frame), with the game's controls:
    - the book behind the ring, the × (`closeButton`, `closeButtonDown` while pressed), the −/+ of the headers and of « Tout »;
    - the list and the text clip to `list` and `detail` (native scroll bars hidden); `barHTML` puts the game's scroll bar in each well (`syncBars`: greyed arrows at the ends, the knob in step; `bindBars`: half a page per arrow, a page per track click, the knob drags);
    - a row's highlight is `questHighlight` tinted in the quest's color (`artTinted()` in `assets/index.ts`) and added over the list (`mix-blend-mode: plus-lighter`; the parts carry no z-index, so the blend reaches the frame);
    - the red buttons, a little bigger than their wells: the `panelButton` pictures as a 3-sliced `border-image` (CSS variables `--pb`, `--pbd`, `--pbo` on the window), « Abandonner » and « Partager » greyed with a tooltip (no such action in the game: the owner, 2026-10-22), « Fermer » live;
    - CSS draws only the reward's name frame (33 % black, it would vanish pixelized).
  - `initSkin` (`ui/skin.ts`, called once by `main.ts` before the creation screen) turns the backdrops and small controls into CSS variables on `#screen` (`--tip`, `--dlg`, `--gdlg`, `--gtip…`, `--gtipbg`, `--hdr`, `--cbx…`, `--db…`, `--pb…`, the glue controls' `--gpb…`, `--gbb…`, `--geb`, `--gcbx…`, `--csh`, `--rot…`, `--wlogo` (see the glue art in content.md), `--dd`, `--ib`, `--ct`, `--colt`, `--ftab…`, `--bf` / `--bb`, `--div`, each with its sizes), read by the stylesheet (`src/styles/main/`): the tooltip, the queue popover, the quest tracker, the outing bar and the queue's role counters in the tooltip's border;
    the chat as the game's (no frame, a translucent log, its tabs faded unless picked; `ui/chat.ts` then scrolls back, with the scroll bar's arrows and an underlined bottom button on its left that flashes while new lines wait below);
    the timer bars of the popups, rolls, proposal and tracker (`barFill` in `barBorder`);
    the popups, the bag's detail box, the side panels and the Aventure window in the dialog's (their title `.wtt` on the plate astride the top border, nearly opaque);
    the proposal, the loot rolls and the offline summary in the gold one (background from the `inner` inset: `border-width` is the inset, `border-image-width` the cell; its variables are `--gdlg*`, since a picture named `--gold` would take the gold text color from every rule under the screen).
    Checkboxes (`cbx()`, `.cbx.on`, `.cbx.lk` keeps its lock), dropdowns (`.sel`, the scroll bar's arrow), the edit box (`.inp`), the dialog's red buttons in popups and the panel button in windows.
    The Aventure window's × (`shell()` in `ui/windows.ts`) and the finder's −/+ use the game's pictures too.
  - The bag (`bagFramed` in `ui/windows.ts`, `#wBag`, `.win.bag`) is the `bagFrame`: « Sac à dos », the ×, the items in the slots at a whole multiple of their pixels (`itemIconSide`), the glows on hover and on the picked stone or supply, a green or better item outlined in its color, the money (`#bagMoney`) in its field;
    the stone's or a supply's box (`bagDetail`) in a box above, at the frame's width: an item has no box (a left click does nothing, a right click uses it, a drag out onto the world destroys it, `docs/ui/hud-and-road.md`).
  - **The windows on frames** (`ui/frame.ts`): `frameArt(id)` gives a frame with every area its window lays something on (`FRAME_AREAS`), else throws naming the missing ones;
    `setFramed` gives the window `fwin` (absolute parts, the frame under them, the ring's picture `fring` under that) and its own class;
    `frameTitle`, `frameClose` / `frameX` / `xButton` (the game's ×, sunk while pressed), `ringImg`, `wellButton` (a red button over a well, greyed with its reason), `columnHeads` (the game's header tabs on an area; `columnTabs` gives the tabs alone, for a `.fcols` box in a panel), `rowGlow`, and the scroll bars (`scrollPart` puts a part and its bar in its well; `scrollWell` lays a part out in a panel, headers over it and the bar beside both; `scrollWidth`; `bindBars` / `syncBars`).
    `renderWin` (`ui/windows.ts`) renders the character, guild and finder windows from its `FRAMED` table (frame, class, content), the world map at `MAP_K` and the bag, and keeps each `.qscroll`'s scroll across re-renders;
    the quest log, the giver's frames, the loot window, the Town window and the summary use the same parts.
    Only the Aventure window (its rules and its loot history) has no frame of the client's (`shell()`, in the dialog's border).
    - Character (`charFramed` in `ui/character.ts`, `.cframed`): the hero's face in the ring, the name as the title, the level line, all 19 slots on their wells (`DOLL_SLOTS`; the item at a whole multiple of its pixels, else the game's empty slot; the shirt well holds the worn shirt, the tabard well a worn tabard item or, failing one, the crest of the reputation tabard `p.tabard`), the hero's sprite (`actorSprite` of `heroSpec`, ×5, facing ahead) with the crest, the racial trait and the auto-equip option in the model's place, the numbers under it.
    - Guild (`guildFramed` in `ui/guild.ts`, `.gframed`): before the charter, « Amis »: « Pas encore de guilde » and the friends' count on the band, the friends, and the box says what founding takes (« Fonder une guilde : 10 pa et 5 amis (3/5) », the registrar);
      after it, « Guilde »: the name field and counts on the band, the roster under « Nom / Classe / Niv. / Équip. / Loyauté » (the gear score against the recommended one at their level, red far under, gold once reached;
      the loyalty sentence as that header's tooltip), a star after the name of a member with a good trait, offline members grey, a click picks a member (`UiState.guildSel`, `data-gsel`), whom the wells' « Emmener » / « Laisser » and « Exclure » (« Retirer » for a friend) act on (greyed with no pick);
      the box has the places and the roster's size (`stateLine`), then the picked member (where they are, how much they play, their loyalty and its drift at the hero's rank, their good traits) or the roster's roles;
      « Fermer ».
      Two tabs under the frame, like the finder's (`UiState.guildTab`, `data-gtab`): the roster (« Amis » before the charter, « Membres » after), and « Raid » (`guildRaidPanel` in `ui/raid.ts`, over the headers and the list): the next raid (`nextRaid`), its lock, its seats by role (« Tanks 3/4 · Soins 8/10 · DPS 20/26 »), the guild's gear against the recommended, the guild's seats and the strangers, the readiness, « Lancer le raid » (`data-raidgo`, greyed with its reason), the loot rule (`#glootrule`, `setLootRule`) and, under DKP, the hero's points and the members' best.
    - Finder (`lfgFramed` in `ui/finder.ts`, `.lframed`): the eye in the ring, roles and type on the band, the panel and who comes along on the black (`guildLine`: « Places de guilde : 2/4 », the companion and how many online members may come; before the charter, that a friend stays in the zone), auto-accept on the strip, `#find` and « Fermer » in the wells, « Donjons » / « Raids » as tabs under the frame (`.cat.ftab`, `bindLfg`).
      A dungeon row has its name (its wing in it), its entrance zone dimmed after it (`.dzn`) and a tooltip (zone, bosses, players);
      the raid tab (`raidList` in `ui/raid.ts`) lists the world's raids, each a card (`raidCard`, `.rcard`: levels, size and bosses, its entrance, its lock this week, `lockLine`, the readiness, `readinessLines` (the seats by role, then « Classes : » the guild's seats by class and, with strangers to come, « Inconnus : » their classes, `compLine`; the seats line's tip says the rule: best equipped first, a class over its share giving way to another guild member, never to a stranger; issue #21), and « Lancer le raid », `data-raidgo`, greyed with `raidBlock`'s reason under it: the level, the guild, the week).
      The window re-renders on `guild` changes while that tab is open (who is online).
      Each dungeon row ends with its « Équipement conseillé » (`gsTag`: `bandGs`, red under 70 % of it, gold once reached, the hero's score in the legend), and the random dungeon's panel shows the one of the hero's level against theirs.
      The star before a dungeon's name is `starOf` (`ui/wishlist.ts`): a boss or pack of it drops a wished item, its tooltip listing them with the chance per run (`wishLines`: « Casque X : 11 % par run »).
      The random panel has « Préférer ma liste de souhaits » (`data-opt="wishFirst"`) with how many dungeons of the hero's level drop a wished item, and no XP reward at the cap;
      at 60 both panels open on « Au niveau 60, les donjons 55-60 donnent les bleus de ta tenue de donjon (Wildheart 3/8) » (`capLine`).
    - World map (`mapFramed` in `ui/worldmap.ts`, `.mframed`): the frame at `MAP_K` = 2 screen px per pixel (`at(r, k)`), the caption or « ◂ Monde » on its band, the canvas on its parchment, beside it a panel in the dialog's border (`.mside`): the zones under « Zone / Niveau / Quêtes / Réputation » (`columnTabs`) in a `scrollWell` with the game's scroll bar, the picked one lit by the gold bar (`zoneList(app)`), the dialog's divider (`.mdiv`), then the picked zone in the game's text colors (`.mzt`, `.mzi`, `.mzs`).
      While it is open, the minimap, the outing bar, the tracker and the queue counters are hidden (a `:has` rule): they would peek around the frame and the panel.
      Its parts: `zoneList`, `zoneDetail`, `captionHTML`.
    - Town (`townFramed` in `ui/town.ts`, `.win.town.tframed`): the client's merchant frame, under « The road in the UI » below.
    - Summary (`showSummary` in `ui/overlays.ts`): the scoreboard, the run on its band (a dark backing behind, transparent in the texture), the rest on the black in a `scrollPart` with the game's scroll bar, its × going back to the zone like « Retour en zone ».
      It carries the run's damage table (`damageBody`, from `standings` in `ui/meter.ts`): a line a member, a bar in their class's colour, their damage, their DPS and, once someone healed, a « Soins » column (the total and the rate);
      the title says « Donjon terminé ! », « Tu as été exclu du groupe » or « Le groupe a renoncé » (`summary 'gaveUp'`: a note under it, no « Inviter » and no prime).
      A raid's (`raidBody`): « Raid nettoyé ! » or « Fin du raid », the bosses down this week of all (tonight's, those of before), the wipes, the epics given out (the hero's), the DKP earned (or « Maître du butin »), the gold, the lock line, the raid's epics and who took each, the hero's loot, the group to recruit;
      no « Relancer la recherche ».
  - The proposal (`ui/queue-indicator.ts`): with the gold dialog, the gold dragon over its corner (`.pready`), and the ready check's marks on the badges.
  - The loot roll frames (`ui/overlays.ts`) say under the item's fit what a Need would cost on it (`.ncost`, « Besoin : −10 patience », « −40 patience et −8 de réputation », from `needCost`, kept current while the hero hasn't chosen), and the Need and Greed buttons' tooltips add it and the rank's roll bonus.
    An item of the world that drops in a dungeon has the wishlist's star in its frame (`data-rwish`, `canWish`) and « ★ Sur ta liste » once wished.
    The item card (`ui/item-card.ts`) has « ★ Souhaiter » / « Retirer de la liste » for such an item too.
    They are Classic's group loot frame (`.roll`, in the gold dialog's border: the item in the game's `itemSlot`, its name on a dark plate, the gold corner).
    They show Need / Greed / Pass as bare icon buttons, `im(choice, 32)` (the client's 16-px dice, coin and pass), lit on hover and sunk when pressed; once picked, the icon and the choice's name.
    A raid's item (`roll.raid`) has two text buttons instead (`.btn.rtx`, `data-rl`: « Enchérir (N DKP) » / « Laisser », « Garder » / « Donner à … ») and who else wants it (`.rwho`: « Plus haut : X (60 DKP) », « Le plus utile à X (+52 d'équipement) »); an item the hero can't wear has no frame.
  - The creation screen's race columns are the sides' banners (`art('banner:<faction id>')`, rebuilt with a slot per race of the side).
  - The hunter's pet frame is `petFrame` (`ui-smalltargetingframe-nomana.png`, rect 118×49 at size 48, areas portrait / name / hp: `ui/hud.ts` `renderPet`; added 2026-10-31, client.json +1.3 KB).
  - The HUD's hero frame and party frames are the client's `playerFrame` / `partyFrame` (`initUnitFrame` fills `#unit`; `pfHTML` in `ui/hud.ts`; 3 screen px per pixel): portrait in the ring, name and level, life and mana on their areas; the party sits under the hero's frame.
    A teammate's level is a round badge over the portrait's lower left (`.pfl`), in its con color against the hero's (`shownLevel`: a friend's or member's own, a carry's once found out, else the hero's).
  - The target frame is the client's frame of the monster's rank (`targetArt(rank)` in `ui/hud.ts`): the plain one for normal monsters (`targetFrame`, no mana bar), the gold dragon for elites and bosses (`targetFrameElite`), the silver one for rares and rare elites (`targetFrameRareElite`).
    The name sits on a hostile red bar, the level in the small ring (the client's skull for a boss), and the name bar lines up with the hero's.
  - The target's portrait is the creature itself (`foePortrait(spec, boss)` in `render/monsters.ts`): its idle sprite facing the hero's frame, framed on its head in a 16-px disc, dark red behind an elite or a boss;
    in a zone the spec the scene draws (`{ display: F.mob.display }`), in a dungeon the side view's (`foeLook` in `render/arena.ts`, the pack's member in front).
  - `artCanvas(id)` gives a picture as a canvas (painted once from `ImageData`) for the flight's map and the other canvases of scenes; the world map window draws its native twin from the atlas, the minimap and the zoomed map the zone's native PNG (`zoneMapNative`).
