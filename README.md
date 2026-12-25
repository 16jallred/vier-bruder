# VIER BRÜDER

A private 4-player military shooter for phones and computers. You can play free-for-all or Team Deathmatch (Team 1 against Team 2, up to four soldiers each, with bots for the places your squad leaves open) on five maps, in first or third person, with touch controls, keyboard and mouse, or an Xbox controller.

- Play: open the GitHub Pages link, then tap **Add to Home Screen** to get an app icon.
- Black Tide map (a hidden submarine base in a storm): `base.js` draws the ready-lit base in `maps/blacktide/`, with rain, wet floors, sea and lightning; `maps/blacktide.js` holds its starts, collision boxes and the bots' walking graph. Everything on it was made for this game; the sky and most surface pictures start from Poly Haven (CC0), see [maps/blacktide/CREDITS.txt](maps/blacktide/CREDITS.txt).
- Toy Room map: `room.js` draws the ready-lit room in `maps/toyroom/` and turns every soldier and weapon into plastic there (Team 1 green, Team 2 tan); `maps/toyroom.js` holds its spawns and collision boxes. It uses models and materials from Google Scanned Objects and Amazon Berkeley Objects (CC BY 4.0); see [maps/toyroom/CREDITS.txt](maps/toyroom/CREDITS.txt).
- Helicopter: `heli.js` (flying, seats, damage, online). A map gets one with `heli: { x, y, z, yaw }`; so far only the Toy Room has one.
- Content (maps, weapons, soldiers, rules): `content.js`
- Engine: `game.js`. Soldiers, first-person arms and weapon models: `chars.js`, with the files in `soldiers/` and `guns/`
- Grenades: `grenade.js` (throw, bounces, blast, how bots use them). Every soldier starts each life with two; `grenade` in `content.js` sets how many, the fuse, the damage and the reach. Phone: hold the grenade button, drag to aim, let go. Xbox controller: RB. Keyboard: G.
- Sounds: `sfx.js` (mixer, and a list of which recording plays when) with the recordings in `sounds/`
- Menu music: `music.js` with one track, `music/menu.mp3`. It starts with the tap on the title screen, loops in the lobby and stops when a match starts.
- Squad voice chat: `voice.js` (and `voice-worklet.js`). Voices go straight from phone to phone, encrypted. Each phone needs the squad voice code once; the code is made in the game's lobby and is never stored in this repository. `rules.voiceNear` and `rules.voiceFar` in `content.js` set how far nearby voices carry in free-for-all.

Credits: soldiers and motion-capture animations come from the [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) avatar library (MIT licence), recoloured and fitted with gear for this game. The weapons are adapted from openly licensed models (CC BY 4.0 and CC0); authors and links are in [guns/CREDITS-guns.txt](guns/CREDITS-guns.txt). All sounds are public domain (CC0) recordings, listed in [sounds/CREDITS-sounds.txt](sounds/CREDITS-sounds.txt). The menu music is “Internal Degeneration” by [Muldjord](http://www.muldjord.com) ([CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/), shortened and without the vocals; the changed track is under the same licence); see [music/CREDITS-music.txt](music/CREDITS-music.txt). three.js (MIT). Online play uses a free public MQTT relay.
