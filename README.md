# 神殿ソルバー（日本語版）

Path of Exile 2 のヴァール神殿プランナー「Temple Solver」の日本語化版です。

- 原作者: Honor（[@honordevs](https://x.com/honordevs) / [HonorCodes](https://github.com/HonorCodes)）
- 原リポジトリ: https://github.com/HonorCodes/a-temple-solver
- ライセンス: Mozilla Public License 2.0（[LICENSE](LICENSE) 参照。原作者のクレジットとライセンス表示を保持しています）
- 日本語化: UI・部屋名・メダリオン名・説明文を日本語化（部屋名・メダリオン名はゲーム内日本語名に準拠）。ソルバーのロジックは原版のままです。

## PCでの使い方（無料・インストール不要）

静的サイトなので、フォルダをそのまま配信すればブラウザで使えます。

ローカルで試す場合（Pythonがある場合）:

```bash
cd temple-solver-ja
python3 -m http.server 8000
# ブラウザで http://localhost:8000 を開く
```

GitHub Pagesで公開する場合: このフォルダを自分のGitHubリポジトリにpushし、Settings → Pages → Branch を `main` / `(root)` に設定すると `https://<ユーザー名>.github.io/<リポジトリ名>/` で無料公開できます。

---

<p align="center">
  <img src="logo.svg" width="72" alt="">
</p>

<h1 align="center">Temple Solver</h1>

<p align="center">
  A Vaal Temple planner for Path of Exile&nbsp;2.<br>
  See where to place each card, which medallions to use and how your bonuses change.
</p>

<p align="center">
  <strong><a href="https://honorcodes.github.io/a-temple-solver/">Open solver</a></strong>
  · <a href="#try-a-turn">Example</a>
  · <a href="#atziri-rush">Rush</a>
  · <a href="#farm-the-temple">Farming</a>
</p>

[![A solved turn with four numbered placements, a B4 upgrade, B6 protection and the resulting temple bonuses](docs/images/turn.jpg)](https://honorcodes.github.io/a-temple-solver/)

## Pick a strategy

| Strategy | What the solver aims for |
| --- | --- |
| **Full Temple** · Default | Build a long chain to the Architect. Leave him alive and clear the rooms each run for currency, gold and gear. |
| **Smithies** | Collect Vaal Infusers from tier III and IV Smithies. Sell them on the Currency Exchange without crafting. |
| **Atziri Rush** | Reach Atziri’s Vault quickly. Collect nearby loot when it fits the boss route. |

**Snake is on by default in Full Temple.** For a flexible layout, turn it off under **Menu → Settings**. The solver remembers your choice on this device.

Hover, focus or tap a strategy for a short explanation. Switch strategies to compare plans for the same hand. Your layout stays in place.

## Try a turn

In the example above, you draw six cards and play four. The Spymaster at **C6** converts the Garrison you place at **B6** into Legion Barracks.

1. Open [Temple Solver](https://honorcodes.github.io/a-temple-solver/). Choose **Full Temple** with Snake on, then **Try example**.
2. Select **Lock layout**, then **Solve turn**.
3. Switch between **Current** and **This turn** to compare bonuses. The blue tile at **B4** marks the Alchemy Lab to upgrade after placing the cards.
4. Open **Turn details** to see the two unused Paths and the room changes.
5. Select **After run** and tap **Central vault · G4**. Opening it costs you the Treasure Vault and its rarity bonus. Tap again to leave it closed.

Monster item rarity rises from **25% to 52%**. Monster packs fall from **33% to 25%** as the Garrison converts. Select **Modifiers** for the full list.

> [!IMPORTANT]
> The example replaces your saved temple. To restore it, undo the changes before you close or reload the tab.

## Plan your own turn

1. **Match the Temple Console.** Start at E9. Tap a tile to set its room, tier or Path exits. Right-click a tile to remove it during setup or after a run. If a room turned into a Path, tap that Path and turn on **Used to be a room**.
2. **Lock the layout.** This prevents accidental edits. In the game, Juatalotli’s Medallion protects one room for one destabilisation.
3. **Enter your hand.** Tap once per copy. Right-click a room to remove one copy, or tap a selected card to remove it. Add only the medallions you have. For Uromoti, choose the room it grants.
4. **Solve the turn.** Follow the numbers in the game. If a step calls for Uromoti, use it before placing that card.
5. **Check the orange cards.** Use Puhuarte in game and select **Rerolled in game**, or choose **Skip reroll** to keep it. Enter only the replacement cards. If you drew fewer, select **Solve now**. If you drew more, select **Cards** to add the rest.
6. **Finish the hand.** Follow the final plan for blue upgrades, room protection and Waystone modifiers before opening the temple.
7. Select **Done in game** once the board matches your temple. If a boss is within reach, record the fight or skip it.
8. **Check the board after the run.** Tap lost rooms or restore any that survived. Select **Matches my temple** or **Nothing changed** to enter your next hand.

If you skip the entire hand, hold **Ctrl** and click **Run Temple** or accept the controller prompt. Unused cards expire.

### Paste a screenshot

Open the Temple Console with your cards and medallions visible. Paste a screenshot anywhere in the planner with **Ctrl+V** or **⌘V**, or select **Paste screenshot** to choose a file. Keep Atziri or the entrance in the frame and move the cursor off the board to hide tooltips.

Check the preview, tap any highlighted slots, then choose **Apply & solve**. **Apply only** lets you edit first. Cropped lists stay unchecked and hidden panels keep their saved contents. Use **Undo** to revert the import.

Screenshots stay on your device. A fresh screenshot can’t show which Paths used to be rooms. Mark those in **Edit** if needed.

### One plan for each stage

The room target sets the pace. Changing it keeps your Snake setting. The solver weighs loot, upgrades and the cost of losing rooms. A smaller temple can be worth keeping.

| Stage      | What the solver favors                                                   |
| ---------- | ------------------------------------------------------------------------ |
| Building   | Extend the chain, improve bonuses and reconnect isolated rooms.          |
| Developing | Add expendable side branches and keep room medallions for repairs.       |
| Farming    | Protect valuable rooms and pass on weak placements when the goal is met. |

<p align="center">
  <img src="docs/images/current.jpg" width="47%" alt="Current layout on a phone with 18 occupied tiles">
  &nbsp;
  <img src="docs/images/future.jpg" width="47%" alt="Future route on a phone with a possible chain across 59 tiles">
</p>

**Current** shows your saved board. **This turn** shows the numbered placements. **After run** estimates what stays. **Future route** builds on that estimate with a possible set of later cards.

You can try a device in **After run** to see the cost before you use it. Only confirmed placements change your saved board. Match the actual losses after you close the temple.

## Atziri Rush

Select **Atziri Rush** to farm Atziri for Zerphi’s Infamy and Atziri’s Communion. Boss kills increase destabilisation, so leave Rush off when you want to keep a long chain.

1. In a level 75+ temple, mark the Architect where he appears in game. Add Royal Access only if it’s already on your board. Lock the layout and enter your cards.
2. Watch the teal route as you add cards. Dashed tiles show gaps. When the hand can finish the route, the board shows the number of placements. Select **Solve rush** and follow the numbers.
3. Select **Architect defeated** after the fight. Enter all the cards you see, including Royal Access if offered. Mark the highlighted tiles once and select **Solve rewards**. Rush can use another reward to close a gap.
4. **Keep Royal Access separate until you can also reach E1.** You can reach E1 first or finish both routes in one turn. A vault can connect the two. Entering with only Royal Access connected risks losing the chamber on exit.
5. When both connect to the entrance, complete the Royal Access ritual. Enter at E1, defeat Atziri and use her Medallion at the vault. Update the board before the next run.

If you already ran with Royal Access connected and E1 out of reach, select **Already ran?** Review the rooms that survived. The solver clears unconfirmed cards and keeps your medallions.

The Architect and console rewards can connect rooms already on the board. To build past them, you still need a Path or a compatible room beside the new tile.

Rush favors the quickest route to another vault opening. It checks the route again after the Architect moves. It can use spare Paths to approach E1 before you have Royal Access. Rush runs stay out of the farming estimate.

On equally fast routes, Rush favors nearby currency, gems and useful modifiers. It can use a spare card for loot without spending a medallion or delaying the fight. No confirmed room bonus raises the drop rate of either Lineage gem.

## Farm the temple

### Set your Temple Atlas progress

Aim for **36 Temple Atlas points**. Take reduced destabilisation early to help keep your rooms. Use **Atziri Rush** for the first boss kills, then build your Snake as you earn the remaining points.

Open **Quick guide** and select **Atziri’s Assets** to see the route. In **Still earning points?**, mark **Transcendent Progress** for tier IV rooms and **Royal Prerogative** for a 15% chance to keep each restricted room. Select **I have all 36 points** when you finish the Atlas. This enables both passives and the full Atlas bonus estimates.

1. Clear maps in Lira Vaal, northeast of the Atlas start.
2. Defeat the Architect to unlock medallions. Use Royal Access to reach Atziri in your own temple.
3. Finish the remaining city maps and boss kills. Take the small reduced destabilisation nodes early.
4. Select **3 · Wealth** for Temple Currency from Atziri’s Vault. For a medallion instead, select **2 · Designs**. This choice only affects the Vault.

Fill available slots with **Temple Tablets**. Look for a **5–10% chance to gain an additional Crystal from Vaal Beacons**. Clear each Beacon before leaving the map.

In level 75+ City areas, **History of the Precursors** offers a fourth Tablet slot after the Burning Monolith. That choice reduces the effect of explicit Tablet modifiers by 25%.

### Choose what to farm

| Goal | Rooms to look for |
| --- | --- |
| Monster drops | Garrisons add packs. Legion Barracks add rares. Commanders make rares tougher and improve their drops. |
| Monster item rarity | Alchemy Labs and ordinary Treasure Vaults raise rarity. |
| Chest loot | Sacrificial Chambers add rare chests. Smithies improve chest rarity. |
| Crafting items | Tier IV Smithy bosses drop extra Infusers. Tier IV Alchemy Lab bosses drop extra Soul Cores, but the encounter can cost the Lab. |
| Currency and gems | Loot Kishara’s Vault for currency and the Vault of Reverence for a random Lineage Support Gem. |

Golem Works boosts military rooms and Smithies. Spymasters boost both labs, Generators, Flesh Surgeons and Transcendent Barracks. Thaumaturges boost Corruption Chambers, Treasure Vaults and Sacrificial Chambers.

The estimate counts the three highest tiers of each room type at full value. Extra copies give less. With all 36 points, the totals include estimates for room variety and rooms with four neighbors.

### Build a Snake in Full Temple

Hover over the underlined step or tap it to see the next part of your route.

1. Use temporary Paths from **E9** through **E8** and **B8** to **B2**. Place an Armoury at **B1**.
2. Build Smithies and Golem Works along one edge. Extend the other with Garrisons, a Spymaster and Commanders. Leave an opening for the Smithy at **A9**.
3. When prompted to move the Architect, keep **F4** and the surrounding tiles clear. Check where he lands after each fight.
4. Save two Alchemy Labs, two Thaumaturges, one Corruption Chamber and one Armoury on Uromoti. A Sacrificial Chamber completes the seven-room link from **H8** to **H2**. Keep both Labs below tier III when possible.
5. As the temporary Paths disappear, build the inner section. Finish with an Alchemy Lab at **E4** beside the Architect at **F4**.

**Already building a different chain?** Match the board you have. The solver can continue an established Generator or opposite-side opening and repair gaps in a long chain. Follow the coordinates on your board.

Once the chain connects, **leave the Architect alive and skip Atziri**. Take Armoury and Smithy rewards. Add spare branches in the center to absorb losses. Opened Treasure Vaults and sacrificed Spymasters can disappear in addition to normal losses.

Temporary Paths let you extend a chain that would otherwise stop. Keep the original Path until the new rooms connect on both sides. Only sacrifice a tile if the game offers it and the rest of the chain stays connected.

**Depot** is a tier I Armoury. **Barracks** is a tier II Garrison. When these two room types alternate, the planner looks for another connection before placing the fourth room, even around a corner. It uses the same check for Smithies and Golem Works.

### Build a Smithy farm

Place **Smithies** near Paths. Add **Golem Works** beside them and a **Generator** beside a connected Path. One Generator can power several Smithies. An Armoury can extend the chain and gain a tier from a Smithy.

**For trade**, take the Vaal Infuser from each tier III or IV Masterwork Forge. Sell the Infusers on the Currency Exchange. Tier IV Smithy bosses drop extras.

**For crafting**, bring matching equipment with 20% quality. Use the forge on that item instead of taking the Infuser. You can raise its quality further, but the forge can corrupt it.

With Transcendent Progress, spend Quipolatl to reach tier IV. Leave a Path exit for the next Generator. Check the power supply after each run. Losing one Generator can lower several rooms.

After all 36 Atlas points, skip the Architect to reduce losses. Leave room for repairs. The counter tracks active Smithies and how many have reached tier IV. **Room estimate** still measures progress toward your total room target.

### Place the Architect’s rewards

Match the Architect’s Chamber during setup. When you connect it, the solver asks about the fight. Select **Architect defeated** to enter the rewards. If you’re already at the console, you can also open it from the map in **Plan**. Selecting **Finish turn** clears unused cards.

1. Check the level range. Use **Before Doryani** for the early console without a fight. Royal Access requires level 75 or higher and only one can exist. Enable **Secrets of the Ancients** if you have that passive.
2. Tap each offered card, once per copy. Mark the highlighted tiles **once for the whole hand**. You can edit the cards without losing your tile selection.
3. Select **Solve rewards**. Check **Optional** before placing the numbered cards. Tap a reward to add it at the suggested tile. Tap it again to remove it. When the temple closes, mark the Architect’s tile, even if he stayed put.

Leave spare slots empty. Farming favors nearby currency and Lineage gems. After all 36 Atlas points, choose Royal Access under **Optional** if you want the fight. Rush prioritizes Royal Access and can add a vault along the way.

Check the unique on the **Ancient Reliquary Vault** card yourself. If you want it, add the vault before confirming.

Use these medallions **before opening the temple**.

- **Estazunti** · Apply it to the Architect’s Chamber for an extra placement slot after the fight. Select **Used it** in the solver. The console highlights the extra slot with the others.
- **Hayoxi** · Reroll one restricted reward already on the board. Enter the result you see in game. Keep Royal Access intact.

The Architect and his rewards can sit off the route. The board only flags disconnected ordinary rooms and Paths.

- **Kishara’s Vault and other restricted rooms** usually expire once accessible, even if you skip them. Check **Loot this run** before a boss fight.
- **Treasure Vault** comes from a normal hand. Clear the room and loot the side chests. Leave the central vault closed for a chance to keep the rarity bonus. Opening it triggers loss. A normal run can still remove a closed vault. Both vault types have one tier.

If you receive a **Sacrifice Room** card with a tier I or II Sacrificial Chamber, mark the eligible rooms. The solver checks the upgrade against lost bonuses and skips sacrifices that break the chain.

### Choose which medallions to keep

Open **Turn details** to see why the solver saved a copy. If all six slots stay full, the solver can suggest a spare by name. To make room for a better drop, discard that copy in game first. Then select **Discarded it** in the solver.

- **Rush** · Keep **Puhuarte** for stalled hands and **Uromoti** for a missing link. Check the room named on each Uromoti.
- **Building** · Keep room cards for repairs. Use **Quipolatl** for upgrades and **Juatalotli** to protect a valuable room for one run.
- **Smithies** · Keep Uromoti copies for Smithies, Golem Works and Generators. Save Quipolatl for tier IV.
- **Full Temple** · Keep repairs and protection. Add **Zantipi** when you can handle harder runs.

#### Set a Waystone limit

Select **Try one** to spend a single Zantipi without setting a recurring limit. For automatic recommendations, open **Add Medallion… → Waystone mods**. Match the active modifiers in game. Leave **Limit** at **Off** to save your copies or set it to a number you can handle.

Once you have bonus rooms, the solver can recommend **Zantipi** up to your limit, even while you build. It saves your copies for later on Rush and boss runs.

Each Zantipi adds one random Waystone modifier, up to eight. The modifiers reroll on each opening. The temple loses one modifier every ten openings. Lowering the limit stops further use until the count falls below it. Active modifiers stay in place.

The counter starts at ten when you add your first modifier. Adjust it if you started tracking partway through. Card rerolls leave it unchanged. The bonus panel lists room effects only.

#### Upgrade a room

Add one **Quipolatl** for each copy you have. If you’ve unlocked **Transcendent Progress**, turn it on in the medallion picker. The solver favors tier III → IV upgrades and keeps spare copies for later.

After placing the cards, use one medallion on each blue tile. The tier shown includes the upgrade. You can upgrade several rooms in one turn, once per room. An early upgrade still counts when a room gains a new neighbor or power.

### Keep the chain running

Each run costs **six Energised Crystals**. You can keep running the rooms that survive. Each entry puts random rooms at risk. When the temple closes, a lost room can leave a Path to preserve a connection.

- **Skip devices you want to keep.** Leave the central Treasure Vault closed. Using the Soul Core Infuser, Gem Corrupter, Corruption Altar or Morphology Mechanism destabilises its room.
- **Watch exposed Spymasters.** One can die to upgrade another. Check the marked rooms after the run. A lock can protect an exposed Spymaster.
- **Apply room medallions before you enter.** The solver marks most tier IV rooms as upgraded. In setup, check **Already used Quipolatl here** against the room you have in game.
- **Build around your rewards.** For example, connect Garrisons and Commanders for monster packs and rare monster effectiveness. Track what you earn while building.
- **Leave room for repairs.** Keep expendable branches and save room medallions for breaks in the chain. A long chain alone cannot protect the rooms inside it.
- **Choose when to fight bosses.** Defeat the Architect for fresh offers or to move his room. Defeating either boss increases losses. Leave the Architect alive once he anchors your farm.
- **Match the board after each run.** Tap lost rooms or tap a red × to restore one. The solver updates tiers and bonuses when neighbors or powered Paths change. Select **Path** to match new exits or **Edit** to correct a tier.

The solver weighs exposed bonuses and recent losses against a new set of rewards. It estimates the tradeoff. There is no confirmed safe room count for boss kills. Collecting an accessible restricted vault has no confirmed extra penalty for other rooms.

Confirm the changes to start your next hand. The layout stays locked between runs. Remove any medallions you spent outside the plan.

### Recover a crowded temple

In **Full Temple**, repair the chain before you extend it. In **Smithies**, check the Generator first. In **Atziri Rush**, check the new Architect tile and whether Royal Access survived.

The solver cannot predict the exact rooms you will lose or where the Architect will move. If the game blocks a placement, check Path exits and former rooms before you confirm the turn.

Paths can bridge gaps, power rooms and help medallion drops. Each one also takes a tile that could hold a bonus room. The solver checks your room target, existing Paths, open space and recent progress.

**Can’t place a Path?** A room that became a Path can carry the route without supporting new Path cards. Tap it and turn on **Used to be a room**. You can also tap the suggested placement to correct its source. The solver tracks new conversions automatically when you record them. Older layouts need this correction once.

One exit on the new card must point at an existing Path card. The exits don’t have to match. A Generator needs a Path exit facing it.

Keep a productive farm and let normal runs open space. If Paths crowd out your goal, **Rush to clear space** starts a temporary boss rush. The Architect can clear some Paths. Atziri usually clears more. Both fights can cost valuable rooms.

Match the surviving layout after each run. The solver resumes farming when the crowding clears or after you defeat Atziri. Your target and farming history stay intact. **Start over** only resets the planner.

### Estimate time and maps

Tap the row below your bonuses. Set your goal, crystals per map and clear times. The defaults are 50 connected bonus rooms, three crystals per map, two minutes per map and six minutes per temple.

After three recorded runs, the solver estimates your remaining runs, maps and time. It uses up to six recent runs to measure how many rooms you add and what fraction you lose. Paths, the Architect and utility rooms do not count toward the goal.

**Growth stalled** means the estimated losses catch up with growth before the goal. Improve upkeep or set a smaller goal. **Rebuild needed** means there are too few spaces left.

| Crystals per map | Maps for ten runs from an empty bank |
| ---------------: | -----------------------------------: |
|                3 |                                   20 |
|                5 |                                   12 |
|                6 |                                   10 |

You can earn currency while you build. Include mapping and repairs when comparing returns per hour.

<details>
<summary><strong>How the solver compares moves</strong></summary>

The solver tests placement orders and keeps a shortlist of promising boards after each move. It estimates Generator range and discounts extra copies of the same room type. It weighs the time to replace lost rooms against bonuses, open branches and the cost of using stored cards.

**Puhuarte** replaces every unplaced ordinary card, including Paths. For example, if you place four of six cards, you draw two replacements. Placed rooms, restricted cards and unused Uromoti stay intact. Recording a reroll spends one Puhuarte and keeps you on the same turn.

The solver can recommend rerolling even one spare Path if a different card could help the farm. Rush checks whether a new card could shorten the route to the Architect or Atziri. You can still draw another Path.

The solver assumes no future medallion drops. When a restricted room expires, it predicts a Path if the remaining rooms need that connection. Removing or restoring nearby rooms updates the prediction. Check the result in game, especially after a boss fight or several losses at once.

</details>

<details>
<summary><strong>Where your temple is saved</strong></summary>

Your temple and settings stay in this browser on this device. Clearing site data removes the save. Undo history lasts until you close or reload the tab.

</details>

## Run locally

Serve the repository directory with Python 3. There is no build step.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [localhost:8000](http://localhost:8000/). Run the tests with a recent version of Node.js.

```sh
node --test
```

## License

The solver’s source code is available under the [Mozilla Public License 2.0](LICENSE). The license does not cover Path of Exile 2 artwork or game icons.
