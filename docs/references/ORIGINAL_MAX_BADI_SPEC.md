# Max & Badi — Figma Prompt Using Existing Images

Owner: Jon Vincent Din  
Updated direction: use the finished images and animation files directly.  
Usage: Extract `Max_Badi_Chibi_Asset_Pack_v1.zip`, import the relevant PNGs/animations, attach this file and `Generated_Asset_Usage_Guide.md`, and use the prompt below. This is a UI/UX design pass.

## PROMPT START

Design the **Max and Badi personal-helper interfaces** for Jon Vincent Din's personal productivity app, on desktop and mobile. The character artwork is already finished. Your work is to organize the supplied images into components and design the interfaces, interactions, and prototype around them.

### Existing mascot assets — mandatory reuse

Use the already generated assets from **Max_Badi_Chibi_Asset_Pack_v1.zip**. Extract the ZIP and import/attach the relevant individual files before designing. The pack contains 64 transparent character PNGs and existing splash/helper animations. `Generated_Asset_Usage_Guide.md` maps their filenames and uses.

**Place the supplied images directly into the design. Do not generate, redraw, trace, vectorize, recolor, replace, or invent additional Max/Badi artwork, costumes, expressions, or poses.** Build editable Figma UI components around the imported raster images; their illustration pixels are not editable vector paths. Reuse existing variants for character personalization. Keep original PNG proportions, transparency, coat colors, markings, accessories, and filenames. Use contain-fit and enough space to preserve ears, paws, props, and tails.

Use the existing three-second desktop/mobile splash animations, two-second idle loops, and static reduced-motion posters. Do not generate replacement animation artwork. If an animation cannot play in the chosen Figma workflow, document its motion with the supplied keyposes/review frames and retain the original animated export for implementation. Clearly label playback limitations.

If required files are inaccessible, list their exact names and show a labeled missing-asset slot. Do not substitute dog emojis, generic dogs, AI-generated lookalikes, or a claim that files were inspected. Other UI visual references may guide layout and controls, but must not replace these mascot assets.

### 1. Character identities

- **Max — main helper:** bigger in bulk, broad and fluffy cream-white body, beige/taupe forehead and cheeks, darker gray-beige floppy ears, teal-blue harness, gold bell, blue booties. Helps with tasks, calendar, bucket list, notes, files, email, and general navigation.
- **Badi — lifestyle helper:** taller, longer, slimmer, short-haired tan body, white face blaze/muzzle/chest/lower legs, softly folded triangular ears, curled pale-tipped tail, orange harness and booties. Helps with workouts, saved presets, calorie/photo diary, streaks, and monthly measurements.

Preserve the supplied identities and proportions. When shown together, Max has more fluffy volume while Badi has a taller, longer build. Use `duo/duo_welcome_01.png` for the paired welcome and `duo/duo_celebration_01.png` for shared celebration.

### 2. Interface direction

Use calm, spacious layouts with readable text and restrained dog motifs. Light background #F5F7FB, white surfaces, slate text #172033, blue actions #4169E1, and teal accents #1D9A96 are the UI fallback. Include a deep-slate dark theme #101827. UI styling may adapt to attached layout references; mascot colors stay unchanged.

Keep large illustrations in welcome cards, open-helper headers, and celebrations. Use the existing launcher portraits in dense tables and document editors. Fit images without distorting or cropping the artwork. Design visible focus, labeled controls, readable contrast, and approximately 44–48px touch targets.

### 3. Existing pose and view components

For each dog, import these files from `{dog}/poses/`: `{dog}_pose_{state}_01.png`.

States: `idle`, `greeting`, `attentive`, `thinking`, `working`, `success`, `reminder`, `confused`, `error`, `offline`, `rest`, `active`.

Import front, three-quarter, and side files from `{dog}/views/`. Place the originals in a labeled review section and use them for identity checks. Reuse ready/quiet portraits from `{dog}/launcher/` for compact controls. Labels remain editable UI text outside the images.

### 4. Existing costume components

Choose files from `{dog}/costumes/{dog}_costume_{page}_01.png`. Both dogs already have variants for `calendar`, `tasks`, `bucket-list`, `notes`, `files`, `emails`, `home-workout`, `gym-workout`, `nutrition`, `achievements`, and `settings`.

Default to Max on productivity pages and Badi on Lifestyle. Switching helpers selects that dog's existing costume file. Do not manufacture new clothing or alter the artwork to satisfy a component variant. Display one foreground companion at a time.

### 5. Helper launcher and companion behavior

Create a compact, approximately 48–56px launcher showing the active dog’s face or bust, with an accessible name and optional short label such as “Ask Max.” Keep its placement consistent and clear of floating add buttons, document controls, bottom navigation, and mobile safe areas.

Default behavior is quiet. Include an optional compact greeting card, minimize, hide, pause animation, and switch-helper controls. Show unread helper activity with a restrained indicator, not continuous movement. A full character illustration belongs in a welcome card or open chat header; dense file tables and editors use the small launcher.

For focus mode, allow the helper to become a small static icon or disappear. Suppress companion suggestions and character UI in the private credential vault. Users can restore a hidden helper from a normal app setting.

### 6. Desktop and mobile assistant interfaces

**Desktop:** clicking the launcher opens an approximately 360–400px supporting pane beside the workspace. Show the dog’s name, role, small character pose, helper switcher, minimize/close controls, conversation history, suggestion chips, and text composer. Keep the main work area usable and avoid covering its controls.

**Mobile:** open a bottom sheet for short interactions with an expand-to-full-screen option. The composer stays above the keyboard and safe area. Offer a full-screen state for longer conversations and a clear return to the originating page. Do not place a large dog illustration above every message and consume the available writing space.

Use readable message spacing, timestamps when useful, and clear differentiation among user messages, helper explanations, proposed actions, pending actions, and action results. Include empty, loading, sending, disconnected, retry, and completed states. Keep text readable in both themes.

### 7. AI actions and reviewable results

Max and Badi can perform permitted actions inside the future app. Prototype this with structured action cards rather than chat messages that merely claim to have changed something.

**Journey A — Max creates a recurring task**

User: “Max, add Review CSIT340 notes every weekday at 7 PM for 45 minutes.”

Show the interpreted title, recurrence, time, duration, and reminder in an editable action card. If the date/time context is ambiguous, show a clarification choice. Then show Creating, success, a link to the created task, and Undo. The task appears in the adjacent workspace. Do not display success before the simulated action completes.

**Journey B — Badi starts a saved workout**

User: “Badi, start my Home Workout.”

Show the saved preset summary, start action, active-session link, and a supportive message. A completed workout can update the streak and unlock an achievement through a grouped result. Planned rest days preserve the streak and receive encouraging rest-day copy.

**Journey C — recovery**

Show an offline or failed-action response that preserves the user’s request and offers Retry or an ordinary manual task/workout control. Do not imply cloud AI can answer offline. Locally usable app features remain accessible.

Low-impact actions may execute with clear Undo. Bulk/destructive changes require an explicit review step. Keep credentials, PINs, verification codes, and unrelated document contents out of helper conversation and action cards.

### 8. Personalization, accessibility, and motion

Design settings for display names, selection among supplied variants, outfit preview, which dog is default in each section, quiet mode, hide/minimize, and reduced motion. Cosmetic settings do not change the helper’s permissions.

Use labeled controls, visible focus, approximately 44–48px touch targets, keyboard operation, and sufficient text contrast. Provide an accessible name for each dog and meaningful status announcements for actions. Do not announce decorative idle motion repeatedly.

Reuse the supplied three-second splash and two-second idle loops. Use existing static poses for greeting, thinking, and success; switch images with simple UI transitions rather than generating new character frames. Keep loops infrequent and avoid constant bouncing. Use roughly 150–250ms interface transitions, with longer character poses only when they do not block input. Provide static equivalents for reduced motion. Confetti and sound are optional and separately controllable.


### 9. Existing splash animation and startup PIN

Use the supplied **three-second** desktop/mobile splash animations in `animations/splash-screen/`. They already show entrance, wave, and settle. Keep the app mark editable outside the art. Connect splash → startup PIN → Calendar, with a skip control and static reduced-motion posters.

Use the two-second loops in `animations/helper-loops/` only when appropriate; default to quiet, unobtrusive behavior. WebP has soft transparency; GIF is a compatibility export; MP4 previews have fixed light/dark backgrounds. These are raster cutout animations, not vector rigs or Lottie. Do not describe them as newly generated by Figma.

If playback is unavailable, use the provided enter/wave/settle PNGs and `review-frames/` to document the sequence. Label the playback limitation and retain the originals for development. No new character frames are needed.

Design PIN setup/confirmation, unlock, incorrect PIN, cooldown, recovery, and configured-device offline states. Startup PIN is separate from the hidden credential vault's additional verification. Keep private app content hidden until unlock.

### 10. Separate review sections and acceptance

Create clearly named pages or top-level sections for Imported Assets, Max, Badi, Costumes & Expressions, Helper Components, Desktop Examples, Mobile Examples, Splash & PIN, and Prototype. Within each, separate Desktop, Mobile, Components, and States.

Deliver reusable image-backed components with helper/state/costume/size variants, editable UI elements, and meaningful interaction flows: open/close, switch helper, contextual costume selection, create recurring task, start saved workout, undo, retry, offline, quiet mode, and reduced motion.

Show Calendar/Tasks with Max open in a supporting pane, Notes with Max minimized, and Lifestyle with Badi. On mobile show the launcher, bottom sheet, expanded chat, keyboard-visible composer, and active workout. Keep the separate Personal Note, DOCX, XLSX, and TXT editor interfaces clear of mascot overlays.

All AI responses and actions are simulated design states. Preserve the app's separate editor requirements. Memoria Drive, Memoria MMD, Memoria references, and Memoria styling remain excluded.

Acceptance: existing asset files are visibly used, dogs retain their identities, each section is easy to review, UI text remains editable, and no replacement dog artwork or animation is generated.

## PROMPT END
