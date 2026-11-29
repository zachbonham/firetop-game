/**
 * "What's new" in the help popup: what players will notice, newest first, in plain language.
 * Every player-visible change (rules, online play, UI) adds an entry here; same-day small
 * things can share one. `date` is YYYY-MM-DD.
 */
export interface ChangelogEntry {
  date: string;
  title: string;
  items: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: "2026-11-29",
    title: "Sound and music",
    items: [
      "The game can now make sound: dice, footsteps, fights, traps, treasure, potions, a chime when it's your turn, and a fanfare when you win. Quiet music plays in the lobby and during the game, a little tenser in the maze and the lair.",
      "Sound is off until you turn it on: press 🔇 at the top of the game, or open Settings (⚙) for Sound, Music volume and Effects volume. Other players' moves stay quiet.",
      "Nothing is told by sound alone: everything you hear is also shown on screen.",
    ],
  },
  {
    date: "2026-11-29",
    title: "Smaller headings on phones",
    items: [
      "On phones, titles and headings are a size smaller and \"What's new\" is more compact: the latest three changes show first, with a button for older ones. Text size in Settings still makes everything bigger.",
    ],
  },
  {
    date: "2026-11-29",
    title: "Who goes first is drawn at random",
    items: [
      "New online games draw the first player at random instead of always starting with whoever made the game. Turns then go round in seat order from them, and the log says who was drawn.",
    ],
  },
  {
    date: "2026-11-29",
    title: "Fixed: tapping a square under a room's name",
    items: [
      "On the wide board, a square right under a room's label (like the path from R6 towards the camp) opened that room's card instead of moving you there. Thanks for the report!",
    ],
  },
  {
    date: "2026-11-29",
    title: "Report a problem",
    items: [
      "Something looks wrong in a game? Press ⚑ at the top of the game page and say what happened. The report is saved with the game as it was, so it can be replayed move by move to find the cause.",
    ],
  },
  {
    date: "2026-11-29",
    title: "Safe exit from the lair",
    items: [
      "Leaving the lair now protects you until your next turn, so nobody can ambush you at the maze entrance and knock your keys out of you.",
      "The attack button now says which key you will take if you win.",
      "Games started under the old rules can't be continued.",
    ],
  },
  {
    date: "2026-11-29",
    title: "Quest log, Pack and Settings",
    items: [
      "Under your health bar, a line tells you what to do next (find more keys, cross the maze, beat the Warlock, open the chest).",
      "Your details are now in three tabs: Quest (your goals, what you know about each room, the Warlock's chest and the game log with filters), Pack (your keys and items, what each does, and a Use button when you can use it) and Players.",
      "New Settings (⚙): Luck and fleeing in fights (moved from the player list), text size, a high-contrast board, reduce motion, keyboard shortcuts, and whether to show the \"Where to?\" list (now off by default).",
    ],
  },
  {
    date: "2026-11-29",
    title: "Easier to read and tap",
    items: [
      "Bigger text throughout, including room names on the board.",
      "Corridors, maze exits, buttons and boxes stand out more clearly against the background.",
      "Buttons and fields are bigger on touch screens, and a gold ring shows where you are when you use the keyboard.",
      "On phones you can pinch to zoom and drag to look around the board. Double-tap an empty spot (or ⤢) for the whole map and again to come back; ◎ appears when you've scrolled away from your token. The view comes back to you when your turn starts, when you move and when a card closes, but never while you're looking around during other players' turns.",
      "Each seat has its own token shape (shield, circle, diamond, triangle) as well as a colour, and the colours are easier to tell apart for colour-blind players. The same shape marks the player in lists and the top bar.",
      "On phones, rooms show just their guard under the name; tap a room for its loot.",
      "You can play from the keyboard: Tab to the board, use the arrow keys to move between the squares you can reach, and press Enter. The panel also lists where you can go (\"Where to?\") and which maze tiles you can re-turn.",
      "Screen readers now hear what happens in the game (your results, other players' moves, and when it's your turn). Cards and help keep keyboard focus inside until you close them, and holding Enter no longer skips past a card.",
    ],
  },
  {
    date: "2026-11-29",
    title: "Every room is guarded, and loot comes in tiers",
    items: [
      "The mountain has 14 rooms now (two of them dead-end side rooms), and each one is guarded by a monster or a trap. Beat the guard to take what's inside.",
      "Every room holds an item, and some hold a key as well. You only see a room's loot once its guard is beaten (or with a Scroll of Seeing).",
      "Disarm a trap by rolling 2d6 at or under your Skill. Fail and you take its damage and are thrown back; the trap stays armed.",
      "Items come in three tiers: common Provisions; uncommon Amulet of Return, Scroll of Seeing and potions; rare Enchanted Swords (+1 and +2), Shield, Boots of Speed and Ring of Regeneration.",
      "Potions are now carried and drunk when you choose, as a free action.",
      "New monsters: the Wolf and the Hobgoblin.",
      "Lucky moves 1 square further on every roll and gets a free Luck token in each fight.",
      "Games saved under the old rules can't be continued.",
    ],
  },
  {
    date: "2026-11-29",
    title: "One invite link per game, and a game-over card for everyone",
    items: [
      "A new game now has a single invite link to share with everyone. Each person who opens it picks a name and hero and takes the next open seat.",
      "The game starts by itself when the last seat is taken, or the creator can start early with 2 or more players.",
      "The link says so when the game is full or has already started. On a device that already has a seat, it just opens the game.",
      "Your name and hero are remembered on this device and filled in the next time you create or join a game.",
      "When someone wins, every player now gets a game-over card saying who won and how, not just the winner.",
    ],
  },
  {
    date: "2026-11-16",
    title: "A board made for phones, and a How to play guide",
    items: [
      "On phones the board stands upright: climb from the Entrance at the bottom, through the rooms and the maze, to the lair at the top.",
      "Your actions sit in a panel at the bottom of the screen, with a strip showing everyone's health.",
      "New ? How to play button on every screen, with the goal, a quick start, the heroes and the rules that surprise new players.",
    ],
  },
  {
    date: "2026-11-16",
    title: "Invited players pick their own hero",
    items: [
      "When you create a game you choose only your own name and hero. Invited friends pick theirs in a waiting room and can change it until the game starts.",
      "The creator can start once at least 2 players have joined (bots count). Seats nobody claimed are left out.",
      "Finished games stay viewable for 30 days, then are cleared away. Games nobody started are cleared after 14 days.",
    ],
  },
  {
    date: "2026-11-15",
    title: "Online play",
    items: [
      "Play with friends over the internet at your own pace: create a game for 2 to 4 players (people or bots) and share the invite.",
      "Each turn has a deadline of 1 hour, 12 hours, 24 hours or 3 days, picked when the game is made. Miss it and your turn is skipped; miss too many in a row and you leave the game.",
      "The game page updates live while you wait, shows whose turn it is and when it times out, and keeps a public game log.",
      "Your games are listed in the lobby on the device you played them on.",
    ],
  },
  {
    date: "2026-11-15",
    title: "Board art and encounter cards",
    items: [
      "The board has new art: stone rooms with name plaques, flagstone paths, a carved maze and pawn tokens for the heroes.",
      "A card pops up when you reveal a room, fight, duel, read a scroll, guess the chest or win. Click a known room to see its card again.",
      "Cards only show for your own moves. What everyone else did appears in a \"Since your last turn\" list instead.",
    ],
  },
  {
    date: "2026-11-15",
    title: "Items, the camp and fairer heroes",
    items: [
      "No room is empty any more: rooms hold monsters, traps or treasure, and treasure rooms give an item such as a potion, Provisions, a Scroll of Seeing, a Sword, a Shield or the Amulet of Return.",
      "A camp sits partway up the mountain. Once you've reached it, a defeat wakes you there instead of at the Entrance.",
      "Hero balance: the Warrior and the Warlock in his lair are a little weaker, the Survivor heals more when resting, and Lucky starts with more Luck and regains it on rest.",
      "Fleeing a fight now costs Stamina, so you can be defeated while running away.",
      "In the maze, re-turning a tile can no longer cut you off from the way back to the maze entrance.",
    ],
  },
  {
    date: "2026-11-15",
    title: "Smoother on phones",
    items: [
      "The new-game seat list fits on a phone screen.",
      "The board is lighter to draw on phones, so taps no longer lag or freeze after a roll.",
    ],
  },
];
