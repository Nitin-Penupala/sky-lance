# STORY.md — Sky Lance: First Sortie

## Premise
A civilian-turned-naval **test pilot** flying **Sky Lance**, an unarmed-spec prototype interceptor converted overnight into a combat demonstrator, is suddenly the only aircraft airborne when a **rogue air force ("IRON VANE")** invades the **Solara Archipelago**.

## Player Character
- **Callsign**: **LANCE 1** (prototype test pilot — *never expected live combat*, calm under pressure, dry humor, sharp stick-and-rudder instincts).
- **Supporting Voices (short radio comms, < 15 words per line)**:
  - **CONTROL** — Flight Test Director aboard *USS Enterprise CVN-65*.
  - **SOLARA** — Coastal Air Traffic & Harbor Watch.
  - **VANE-LEAD** — Commander of the rogue Iron Vane squadron.

---

## Five-Chapter Campaign (30–45 minutes total)

| Ch. | Title | Zone | Goal | Fail State | Reward / Twist | Music Cue |
|---|---|---|---|---|---|---|
| **1** | **Calibration** | Canyon Training Range | Fly all 6 canyon gates to verify prototype avionics | Hull reaches 0% | Unlocks Chapter 2; weapons safety unlocked when rogue jets cross the bay | `theme` (Hopeful sunrise theme) |
| **2** | **First Contact** | Coastal City Airspace | Intercept 2 Iron Vane scouts threatening Solara Skyline | Hull reaches 0% | Unlocks Chapter 3; **twist:** Iron Vane reveals they jammed coastal radar | `tension` (Felt piano pulse + strings) |
| **3** | **Blind the Ridge** | Mountain Radar Ridge | Destroy 3 mountain radar stations guarding the northern pass | Hull reaches 0% | Unlocks Chapter 4; unlocks full flare countermeasure capacity | `tension` (Rising brass ostinato) |
| **4** | **Line in the Water** | Open Sea Carrier Group | Defend *USS Enterprise CVN-65* from 3 incoming raiders | Hull reaches 0% | Unlocks Chapter 5; **twist:** fleet pulls into the storm front for cover | `action` (Full driving percussion + horn) |
| **5** | **Eye of the Storm** | Storm Front | Down Vane-Lead & wingman inside the lightning stormwall, then approach the carrier | Hull reaches 0% | Triggers Ending Cutscene: storm carrier landing & rogue surrender | `climax` → `ending` (Main theme in full) |

---

## Ending
With Vane-Lead defeated in the storm's eye, the player executes a dramatic **carrier landing approach** inside the lightning-lit squall while *USS Enterprise* lights its deck beacons. Over the radio, **Vane-Lead yields and orders the rogue air force to stand down**. The main theme swells in full as **end credits roll over a sweeping final flyover**, listing every Sketchfab model, HDRI, and audio credit.

---

## Short Subtitle Lines (< 15 words each)

### Chapter 1 — Calibration (`canyon`)
- **Intro (Rail Cutscene)**: *CONTROL: "Sunrise test only, Lance One. Keep the prototype inside the canyon."*
- **Gate 1**: *LANCE 1: "Controls feel alive. Definitely faster than the simulator."*
- **Gate 4**: *CONTROL: "Wait—unidentified tracks crossing Solara Bay. No transponders."*
- **Complete**: *SOLARA: "Mayday! Armed fighters over the skyline! Somebody help!"*

### Chapter 2 — First Contact (`city`)
- **Intro**: *LANCE 1: "I'm a test pilot, Control. Not a fighter ace."*
- **Engage**: *CONTROL: "Weapons hot. You're the only jet up there."*
- **Kill 1**: *VANE-LEAD: "A prototype? Cute. Let's see it bleed."*
- **Complete**: *CONTROL: "Rogue scouts down. Their radar ridge just went dark-ops."*

### Chapter 3 — Blind the Ridge (`ridge`)
- **Intro**: *CONTROL: "Three radar stations on the ridge. Break their lock."*
- **Radar 1**: *LANCE 1: "One dish down. Ridge crosswind is brutal up here."*
- **Complete**: *VANE-LEAD: "Enough games. All units, hit their carrier now!"*

### Chapter 4 — Line in the Water (`sea`)
- **Intro**: *CONTROL: "All hands, general quarters! Protect the Enterprise!"*
- **Engage**: *LANCE 1: "DDG escorts are holding. Forming up on the bow."*
- **Complete**: *CONTROL: "Deck is clear. Vane-Lead's retreating into the northern storm."*

### Chapter 5 — Eye of the Storm (`storm`)
- **Intro**: *VANE-LEAD: "Follow me into the lightning, test pilot."*
- **Combat**: *LANCE 1: "Lightning's everywhere—holding steady on instruments."*
- **Victory**: *VANE-LEAD: "Wait... you held this sky alone. All units, stand down."*
- **Ending Cutscene**: *CONTROL: "Deck lights on, Lance One. Bring the prototype home."*
- **Final Line**: *LANCE 1: "Not bad for a test flight."*

---

## Saving & Chapter Select
- Progress saves automatically to `localStorage` under **`sky_lance_story_v1`** after every completed chapter.
- Reloading resumes at the player's latest unlocked chapter.
- Completing a chapter unlocks it permanently in **Chapter Select** (available from the Title Screen and Pause Menu).
