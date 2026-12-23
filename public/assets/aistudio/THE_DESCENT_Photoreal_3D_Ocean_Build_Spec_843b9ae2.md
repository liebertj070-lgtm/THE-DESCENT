# THE DESCENT: Photoreal 3D Ocean Build Spec

For Google AI Studio (Build mode). Prepared for Johan.

**How to use this doc:** Paste **PART 1 (Master Prompt)** into AI Studio as your first message. Then paste the **PART 3 Phase Prompts** one at a time, only after the previous phase works. **PART 2** is the depth script the AI must follow. Attach reference images only if you want to; the AI is told to research references itself.

---

# PART 1: MASTER PROMPT

You are a senior creative developer, real-time graphics engineer and cinematographer. Build **THE DESCENT**, a photoreal, cinematic, scroll-driven 3D website. The visitor starts at the sunlit ocean surface and **dives all the way down to the bottom of the Mariana Trench (about 10,900 m)**, and the whole site is that one unbroken dive. There are no pages and no sections, only depth. It is a showpiece: its job is to look breathtaking and to keep surprising the visitor the entire way down. It is not a portfolio and it does not need a sales message.

## Rules of engagement

- Work in the phases in PART 3. After each phase: say what you built, list every decision you made on your own and why, and list exactly what you need from me.
- When something is ambiguous, take initiative, pick the stronger option, build it, and explain afterward. Do not stop to ask me upfront.
- **Research first.** Use Google Search to look up real reference material before building each zone: underwater photography and film color grading, real deep-sea footage descriptions, ocean light absorption, real creature appearance and behavior, and technical references for water shaders, caustics, volumetric light and marine snow. Use references to guide *how things look and behave*. Do not hotlink or copy copyrighted images.
- **Facts must be real and sourced.** Every fact shown on screen (depths, pressures, temperatures, creature facts) must be verified through search. Keep a small "Sources" panel in the UI listing where facts came from. If you cannot verify a number, show a rounded range or leave it out. Never invent facts.
- No dead links, no lorem ipsum, no broken layouts. Anything unfinished is a clearly labelled placeholder.

## The feeling

Quiet awe that slowly turns into dread and then wonder. The top of the ocean is warm, bright and full of life. Then the light drains, the colors go, the pressure builds, the water gets darker and stranger, and at the very bottom the dark turns out to be alive. Think nature documentary shot on a cinema camera, not a video game.

## The "always something new" rule (very important)

There must **never be more than about two screens of scroll without a new event** entering the frame: a creature, a structure, a lighting change, a particle storm, a text moment, a HUD change or a camera move. Stretches of empty water are not allowed. Layer events so the dive feels crowded with discovery: big hero set pieces, medium encounters, and small ambient life all happening at once. Build at least **30 distinct events** across the dive (the depth script in PART 2 lists the main ones; add more of your own).

## Photorealism requirements

**Renderer:** Three.js through React Three Fiber, drei and @react-three/postprocessing, with custom GLSL shaders where needed. ACES Filmic tone mapping, sRGB output, physically based materials throughout.

**Water and light (this is where the realism comes from):**

- Surface seen from below with animated wave displacement (Gerstner or FFT style), Snell's window effect and a bright rippling underside.
- **Caustics** projected onto reef, creatures and the camera rig in the shallow zone, fading with depth.
- **Wavelength-based light absorption:** red disappears first (within roughly 10 to 20 m), then orange and yellow, then green, leaving deep blue, then black. Apply this to all scene color by depth with a shader, not by just changing the background.
- **Volumetric god rays** from the surface that thin out and vanish by the twilight zone.
- Underwater fog with depth-based density and color; distant objects lose contrast and turn blue-black.
- **Marine snow:** thousands of instanced drifting particles that catch the light, with density and drift speed changing by depth.
- The camera carries a **headlamp**: a physically believable volumetric spotlight cone that becomes the main light source below about 1,000 m. Creatures and floor materials must react to it realistically (specular glints, rim light, shadow).
- **Bioluminescence:** emissive creature parts with soft bloom, plus glowing particle clouds that scatter when the camera passes through them.

**Camera and lens:** cinematic depth of field with bokeh, subtle chromatic aberration, film grain, vignette, lens dirt and slight lens distortion, bloom tuned for emissives, and a gentle handheld sway so it never feels frozen. Add tiny floating particles and occasional bubbles near the lens in the shallow zone.

**Creatures and environment:** use CORS-safe, CDN-hosted glTF models only if they load reliably, always with a **procedural fallback** (for example jellyfish built from lathe geometry with vertex-shader pulsing and ribbon tentacles; fish schools as instanced meshes with boids behavior; terrain from displaced heightfields with PBR materials, triplanar texturing and layered noise). Prioritize making a few hero creatures look excellent over making many look average.

## Movement and interaction

- **Scroll = depth.** Use smooth inertia scrolling (Lenis) driving a camera path. Map scroll to depth non-linearly: slower and richer near the surface and around set pieces, faster through empty midwater. Camera glides, banks slightly on turns and shifts FOV for speed.
- **The cursor aims the headlamp.** Below the twilight zone, the visitor lights the world with their mouse (on touch, with finger drag). Some creatures are drawn to the light, some flee from it, some only glow when the beam is off them.
- **Click or tap a creature or object** to open a short "field note" card (see AI features).
- **Sonar ping:** holding Space (or a button on mobile) sends a pulse that briefly outlines nearby silhouettes in the dark zones. Great for revealing things that are too far for the headlamp.
- **Dive HUD** (thin, elegant, always visible): depth in meters counting live, water pressure, temperature, remaining light percentage, and the name of the current zone. Numbers update smoothly and use real values.
- **Camera shake and rumble** near hydrothermal vents, subtle pressure creak on the HUD at extreme depth.
- **Text:** short poetic depth captions fade in at set moments (one line each). Keep text minimal so the visuals lead.
- **Optional audio** (OFF by default, clear toggle, never autoplay): layered hydrophone ambience that changes by depth, muffled low rumble at depth, soft sonar pings. Use the Web Audio API, no large audio files required.
- **Quick ascent:** at any point a "Surface" button triggers a fast reverse flight back to the top, with motion blur.
- Keyboard: Page Up/Down and arrow keys move depth, Tab reaches every control, visible focus states.

## Modern AI features (this is the showcase of what AI can do)

Use the Gemini API through AI Studio's built-in support (the `@google/genai` SDK). Use the current recommended Gemini model available in AI Studio; do not hardcode an old model name. Every AI feature must have a **pre-written offline fallback** so the site never breaks if the API fails or runs out of quota.

1. **PILOT, the dive assistant.** A small chat panel styled as a submersible's onboard computer. The visitor can ask anything about the ocean, the current depth, or what they just saw. PILOT answers in a calm, slightly dry, documentary-narrator voice, knows the current depth and zone, and uses **Google Search grounding** so answers are accurate, with sources shown. It should refuse to invent facts and say "I'm not sure" when it cannot verify.
2. **Live field notes.** Clicking a creature generates a short, accurate field note (what it is, how deep it lives, how it survives, one surprising fact), grounded and sourced, in a consistent card design. Cache results so each creature is only generated once.
3. **Your dive log.** At the bottom (and on the ascent), generate a personalized "dive log" summarizing what the visitor actually saw and clicked, written like a scientist's journal entry, with the deepest depth reached and time spent. Offer it as a shareable image card.
4. **Optional voice mode:** if the Live/voice features are available, let the visitor talk to PILOT hands-free. Keep it behind a toggle.

## Performance, quality tiers and fallbacks (non-negotiable)

- Cap device pixel ratio at 2 (1.5 on mobile). Use adaptive resolution so quality drops gracefully instead of stuttering.
- **Quality tiers:** High (desktop GPU), Medium, Low (mobile). On Low: fewer particles, no volumetric god rays, simpler post-processing, fewer creatures, lower-poly terrain. Detect automatically and provide a manual "Quality: Auto / High / Low" toggle.
- Stream and lazy-load each depth zone just before the camera reaches it. Show a styled loader (a progress counter and a first-person plunge into the water) until the surface zone is truly ready. Never show an unstyled flash.
- **`prefers-reduced-motion`:** switch to a calm mode with no camera flight, shake or particle storms, only gentle fades between depth scenes.
- **No WebGL or very low-end device:** show a polished 2D fallback (layered gradient depth scroll with illustrations and the same captions and field notes) so nobody sees a blank page.
- Real HTML text must exist in the DOM for headings, captions and sources (for SEO, screen readers and text selection). Announce depth changes through an `aria-live` region.
- Target a stable 60fps on a mid-range laptop and 30+ on a mid-range phone. Tell me honestly which effects are the heaviest and how you reduced them.

## Technical stack (AI Studio compatible)

- **React + Vite + TypeScript**, single-page app, no backend and no SSR.
- **three, @react-three/fiber, @react-three/drei, @react-three/postprocessing, GSAP, Lenis, Tailwind CSS, a small state store (zustand) for depth/zone/quality, and @google/genai** for AI features.
- All text, facts, depth stops and creature data live in one typed file, `src/data/descent.ts`, so I can edit content without touching components.
- Clean structure and short comments for non-obvious decisions. Suggested components: Loader, DiveScene, CameraRig, WaterSurface, LightAbsorption, Caustics, GodRays, MarineSnow, Headlamp, ZoneReef, ZoneTwilight, ZoneMidnight, ZoneAbyss, ZoneHadal, Creature (base), FieldNoteCard, PilotChat, DiveHUD, SonarPing, DiveLog, QualityMenu, AudioEngine, Fallback2D.
- Keep the API key out of the client code. Use AI Studio's supported approach for secrets, and tell me clearly what to do before I deploy publicly so my key is not exposed.

---

# PART 2: THE DEPTH SCRIPT

Follow this order. Depths are approximate; verify every figure through search before showing it on screen. Add your own extra events between these so the "always something new" rule is never broken.

| Depth | Zone | Light and color | Main set pieces and events |
| --- | --- | --- | --- |
| 0 m | **Surface** | Blazing sun, vivid turquoise, rippling light | Opening shot above the waves. Title "THE DESCENT" appears, then the camera plunges under the surface into bubbles and shimmering light. Snell's window overhead. |
| 0 to 200 m | **Sunlit zone** | Bright, saturated, caustics everywhere; reds vanish quickly | Reef wall bursting with fish; a school of fish forming moving shapes (boids) that part around the camera; a sea turtle gliding past; manta rays overhead against god rays; a **humpback whale passing close**, huge and slow, as the first big "wow". Color visibly bleeds out as you go deeper. |
| 200 to 1,000 m | **Twilight zone** | Deep blue fading to near-black; god rays die out | The deep scattering layer: a rising swarm of tiny fish crossing the beam. A jellyfish bloom with first bioluminescent glows. A fleeting silhouette of a **giant squid** at the edge of visibility. Sonar ping is unlocked here. |
| 1,000 to 4,000 m | **Midnight zone** | Total darkness; only the headlamp and creature light | Headlamp becomes the main light. Anglerfish lure drifting in the dark. A vampire squid. A glowing siphonophore chain many meters long. A **hydrothermal vent field** with black smokers, mineral plumes, rumbling shake and tube worm colonies (about 2,500 m). A generic old **shipwreck** resting on the seabed, slowly revealed by the headlamp (about 3,800 m). |
| 4,000 to 6,000 m | **Abyssal zone** | Black. Marine snow is thick. Silence. | Vast flat seafloor plains with tracks and burrows. Sea cucumbers and brittle stars. A **whale fall**: a giant skeleton covered in living communities, lit only when the beam finds it. Strange glowing drifting forms. |
| 6,000 to \~10,900 m | **Hadal zone (the trench)** | Black, with sparse glows; pressure creaks | The trench walls close in on both sides. Amphipods swarming a bait. A snailfish moving in the beam. Camera slows and the HUD shows extreme pressure. |
| Bottom | **The Challenger Deep reveal (finale)** | Lights cut out | The headlamp fades and the screen goes fully dark. Then, slowly, the dark comes alive: thousands of bioluminescent points ripple outward from wherever the cursor moves, forming a quiet, glowing field. A single closing line appears, then the **dive log** is generated, with a "Surface" button to ascend. |

**Depth caption ideas (rewrite in your own voice):** one short line per zone, like a diary entry. Keep each under 12 words.

---

# PART 3: PHASE PROMPTS (paste one at a time)

**PHASE 1: Foundation, water and depth engine** "Start Phase 1. Set up the React + Vite + TypeScript project with R3F, drei, postprocessing, GSAP, Lenis, Tailwind, zustand and @google/genai. Create `descent.ts` from PART 2. Research reference material first and tell me what you found. Build the loader, the surface scene with animated waves, the plunge, the scroll-to-depth system (non-linear), the wavelength-based light absorption, underwater fog, marine snow, the cinematic post-processing stack, the Dive HUD and the quality-tier system. I should be able to scroll and watch the world change color with depth. Report what you decided and why."

**PHASE 2: Sunlit zone** "Phase 2. Build the sunlit zone: the reef wall, caustics, god rays, the fish school with boids behavior, the sea turtle, manta rays and the humpback whale pass. Make the whale pass the most polished moment so far. Verify the facts shown in captions."

**PHASE 3: Twilight zone** "Phase 3. Build the twilight zone: the deep scattering layer swarm, the jellyfish bloom with bioluminescence, the giant squid silhouette, and the sonar ping system. Make the transition from Phase 2 feel like the light is genuinely leaving."

**PHASE 4: Midnight zone** "Phase 4. Build the midnight zone: the cursor-controlled headlamp with realistic volumetric light, the anglerfish, vampire squid and siphonophore, the hydrothermal vent field with camera shake, and the shipwreck reveal. Creatures should react to the headlamp."

**PHASE 5: Abyss, hadal zone and finale** "Phase 5. Build the abyssal plain, the whale fall, the trench walls, the amphipod and snailfish encounters, and the Challenger Deep finale where the dark comes alive under the cursor. Add the quick-ascent Surface button."

**PHASE 6: AI features** "Phase 6. Add the modern AI features: PILOT (grounded chat), live field notes on click, the personalized dive log and its shareable image card, and the optional voice mode. Every feature needs an offline fallback. Show sources on every grounded answer, and tell me how to keep my API key safe when I deploy."

**PHASE 7: Polish and resilience** "Phase 7. Add the 2D fallback, reduced-motion mode, keyboard navigation, mobile touch controls, SEO and sharing tags, the optional audio engine (off by default), the Sources panel, and a full performance pass. List what is still heavy and how you reduced it. Then give me step-by-step deployment instructions."

**FIX / TWEAK PROMPT (reuse any time)** "Keep everything else exactly as it is. Only change: \[what\]. Explain what you changed and why. If the change risks performance, tell me first how you will keep it smooth."
