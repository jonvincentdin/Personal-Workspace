# Personal Space — Max and Badi Original Assets & Mock AI UI

**Asset authority:** Existing originals from `Max_Badi_Chibi_Asset_Pack_v1.zip` and `Generated_Asset_Usage_Guide.md`. None of the provided screen reference PNGs supersede the supplied dog artwork.

## Identities

- **Max:** larger/broader fluffy cream-white dog, beige/taupe face markings, darker floppy ears, teal harness, gold bell, blue booties. Primary for Plan, Goals, Workspace and Inbox.
- **Badi:** taller/slimmer, short-haired tan dog, white face/chest/lower legs, softly folded triangular ears, pale-tipped curled tail, orange harness and booties. Primary for Lifestyle.

## Asset mapping

- Splash: `duo/duo_welcome_01.png`; `animations/splash-screen/max-badi_splash_intro_desktop_01.webp` and `max-badi_splash_intro_mobile_01.webp` when actually supplied.
- Compact floating launcher: `{dog}/launcher/` original portraits (approx. 48–56px).
- Helper pose: `{dog}/poses/{dog}_pose_{state}_01.png` with `idle`, `greeting`, `attentive`, `thinking`, `working`, `success`, `reminder`, `confused`, `error`, `offline`, `rest`, `active`.
- Page costume: `{dog}/costumes/{dog}_costume_{page}_01.png`, use the correct original filename if present.
- Full chat header only: medium-size original PNG. Dense editors: minimize or hide image.

Do **not** produce fresh character images or animations, remove assets from source directories, switch Max/Badi identities, or silently replace missing originals. Keep filenames and aspect ratios. Implement a readable missing-asset slot and log the required file path if assets are absent. Do not fabricate possession of the ZIP.

## Helper interface

A labeled launcher `Ask Max` or `Ask Badi` opens a desktop 360–400px docked right pane with header, switch/minimize/close, scrolling transcript, quick prompts, input composer, action cards and result messages. Mobile uses a bottom sheet/full-screen chat with keyboard-aware composer. One primary active dog, switchable. Hide or minimize for focus mode, private vault, dense tables and docs.

## MOCK AI ONLY

No LLM API, no remote network, no hidden agent. Use scripted intent matches from fixture inputs (or selection chips) for these example journeys:
1. Max creates weekday 7 PM CSIT340 study task (45 min): prompt → editable proposal → Confirm → local state task appears → Undo.
2. Max plans Japan bucket-list goal: proposed steps → Confirm → local sample goal and milestones → Undo.
3. Badi starts Home Workout: confirm preset → active local workout → finish → update sample local streak.

Unknown text may receive an honest `This demo supports sample commands` reply; never pretend any uncontrolled AI reasoning or external side effect. Provide a clear `Prototype action` label and reversible local result. No PINs, real credentials, vault content or email bodies in AI context.
