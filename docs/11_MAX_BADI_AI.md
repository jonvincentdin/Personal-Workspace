# 11 — Max and Badi: original asset identity, companion UI and safe actions

## Existing mascot artwork is mandatory

The earlier design brief refers to `Max_Badi_Chibi_Asset_Pack_v1.zip` and `Generated_Asset_Usage_Guide.md`. These actual asset files are **not inside this handoff**. Search the existing repository first for originals; if missing, report exact needed filenames and render a *labeled missing-original slot* without inventing, redrawing or substituting generic dogs. Do not crop a screenshot to extract a dog. The UI screenshots in `references/screen-previews/` are visual references, not original mascots.

**Max:** broad, fluffy cream/white body, beige/taupe forehead and cheeks, darker gray-beige floppy ears, teal-blue harness, gold bell, blue booties. Main helper for Plan, Goals, Workspace, Inbox.

**Badi:** taller/slimmer/longer, short-haired tan body, white blaze/muzzle/chest/lower legs, softly folded triangular ears, curled pale-tipped tail, orange harness and booties. Main helper for Lifestyle.

Reuse original files unchanged when available:

```text
max/poses/max_pose_{idle,greeting,attentive,thinking,working,success,reminder,confused,error,offline,rest,active}_01.png
badi/poses/badi_pose_{state}_01.png
max/launcher/*             badi/launcher/*
max/costumes/max_costume_{page}_01.png
badi/costumes/badi_costume_{page}_01.png
duo/duo_welcome_01.png      duo/duo_celebration_01.png
animations/splash-screen/max-badi_splash_intro_desktop_01.webp
animations/splash-screen/max-badi_splash_intro_mobile_01.webp
```

Paths above represent expected **asset-pack relative** patterns, not a claim they are present in project. Validate filenames against actual assets/guide. Preserve proportions, transparent pixels and costumes. In editors and tables use a 48–56px launcher, not large art. Provide reduced-motion static pose.

## Chat UX

- Launcher `Ask Max` / `Ask Badi`, accessible name, small portrait; desktop docked pane approximately 360–400px; mobile bottom sheet with expand-to-full-screen and keyboard-safe input.
- Header with companion switch, minimize, close, quiet mode; text composer, suggested actions, chat history, loading/failed/offline feedback. Keep user messages separate from assistant explanations and **structured action cards**.
- Show no artificial success before a persisted API result. Auto-scroll accessible, preserve draft on minimize, allow Retry on network failure. Vault entirely hides assistant and excludes secret values.
- Only request relevant user-selected context; do not send all notes/emails/files to a model by default.

## Baseline action engine without paid AI

User wants strictly free-only. Begin with a **transparent deterministic local/parser-assisted command system** for documented intents; if a local Ollama model is already running and user has expressly enabled it, a server-local model adapter may improve freeform parsing. No secret cloud API keys, no paid inference, no fabricated true LLM functionality. If no model is connected, label the input `Assistant commands / suggested actions`, not open-ended general intelligence.

### Supported intents / cards

1. **Task creation:** “Max, add Review CSIT340 notes every weekday at 7 PM for 45 minutes.” Proposed fields: title, repeat `Mon–Fri`, time 19:00 in user timezone, duration 45 minutes, default reminder (editable), project if relevant. Buttons Edit/Confirm/Cancel. Confirm -> API create task+rule -> real task in Plan and Calendar -> `Open task` / `Undo`.
2. **Task edits:** “Move tomorrow's project presentation to Friday.” Resolve target by authorized search, show exact selected task and proposed date/time; if ambiguous ask which task or timezone. User confirmation for series edit scope.
3. **Goal creation:** “Help me plan a trip to Japan.” Propose bucket-list goal with optional date left empty until supplied, milestones/tasks and linked project choices. Review before saving; no forced calendar date.
4. **Workout:** “Badi, start my Home Workout.” Lookup actual saved preset and show preview; Confirm Start creates session and opens active Workout screen. Completing sets/workout updates streak and grouped notifications from server result. If no preset exists, suggest creating one; never pretend to start it.
5. **Link note to task / find calendar slot / create routine:** only for explicitly authorized owner data. Proposed actions include selected record IDs, time, effects, Undo where reversible.
6. **Recovery:** offline/failed action preserves intent/payload and offers Retry or manual control; no claim cloud AI works offline.

## Mutation pipeline

```
message/suggestion chip
  -> classify safe supported intent
  -> resolve referenced owner-owned entities
  -> check missing fields or ambiguous targets
  -> show editable action card (`status=proposed`)
  -> user reviews and presses Confirm
  -> server validates identity, payload, permissions, idempotency
  -> domain service writes to Neon in transaction
  -> API returns canonical record / error
  -> UI shows actual success, linked source screen and Undo
```

For low-risk tasks with undo, product may permit direct execution if explicitly configured. For destructive, bulk, credential or provider changes: require explicit review and sometimes additional verification. Never execute raw user-provided SQL/JavaScript or untrusted content from email/document as an app command. Log action execution without private content.

## Agent acceptance

- Max/Badi identities/assets correct and image-backed.
- Both companions work on desktop/mobile; switching updates name and costume without losing chat draft.
- Proposals are editable; Cancel leaves data unchanged; Confirm results in an actual database record visible in same view and on reload; Undo truly reverses eligible changes.
- No `WORKING_REAL` label for mocked generative AI; unavailable model explained.
- No password, vault secret, PIN, OAuth token or unrelated document content leaks into chat/API logs.
