// Wave 3 module panels register themselves here: one import line per module file, e.g.
//   import './military';   (src/ui/panels/military.ts calls registerPanel('army', …))
// Each wave 3 builder adds only its own line.
// Dec 2026: the quick menu (Tab in a hero run); first, so that while it is open the numbers are its own
import '../hud/quick';
import '../hud/bar';
import './politics';
import './combat';
import './advancement';
import './military';
// civilization pass, wave B: the battle's command HUD (group bar, banners, order wheel; registered through src/ui/core/extHud.ts)
// and the tactical view (the ext panel 'battle'), which imports it
import './battle';
// civilization pass, wave B: the law (patrols, captivity) and its HUD plaque
import './law';
import '../hud/law';
// civilization pass, wave B: builder mode (B) and the ruler's seat of government (U)
import '../builder/builder';
import '../ruler/ruler';
// civilization pass, wave B: living as anyone (B6)
import './liveas';
import './accolade';
// H1: "Go to…" — the skip of the walk within your lands (`;`)
import './goto';
// overhaul: "Send for…" — goods and folk from afar, and your people held by others (ransom, smugglers)
import './imports';
// hero pass (docs/HERO.md): the Hero page (U in a hero run)
import './hero';
import './saddle';
import './warmap';
// owner's pass (Dec 2026): highwaymen on the road, the warden at the gate (docs/ROADS.md)
import './meet';
import './stores';
import './scene';
import '../hud/hero';
export {};
