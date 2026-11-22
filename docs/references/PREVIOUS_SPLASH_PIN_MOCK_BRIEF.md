# Personal Space — Signature Splash, Welcome, PIN & Authentication UI (React Frontend Demo)

## Required sequence and screen inventory

1. `SplashDesktop`: 1440px clean page, unobtrusive wordmark and two **original supplied** Max/Badi mascots; visually strong, refined, calm. Hero copy: **A little more space for what matters.** Alternative supporting line: *Plan your day. Make room for your dreams.* Keep large empty breathing room, no dashboards or extra promo blocks. A subtle slim progress indicator and `Skip intro` link.
2. `SplashMobile`: 390px vertically balanced with safe-area spacing. Logos, centered dog duo, tagline, progress and skip at bottom.
3. `WelcomeDemo`: return/new-user switch, `Continue to demo sign-in` and `Explore demo` where appropriate.
4. `SignInDemo`, `RegisterDemo`, `VerifyEmailDemo`, `ForgotPasswordDemo`: properly styled and form-validating but **no actual accounts/emails/server**. Do not ask user to submit real credentials; label mock.
5. `PinSetupDemo`: six masked PIN cells, keypad, next/confirm. Keep any example secret only in memory, never plain-text persistent storage.
6. `PinConfirmDemo`: six cells, mismatch feedback, retry.
7. `PinUnlockDemo`: welcome back, six masked cells, keypad, submit automatically after six digits; desktop keyboard and backspace; `Forgot PIN?` and `Switch demo user`.
8. `PinIncorrectDemo`: visible explanatory error, screen-shake only if motion allowed, clear cells, retry count.
9. `PinCooldownDemo`: countdown for repeated demo incorrect attempts; still not real security.
10. `PinRecoveryDemo`, `OfflineDemo`, `SessionExpiredDemo`: clear educational simulated recovery/status states; do not imply actual cloud identity access.
11. `ReducedMotionSplash`: static poster containing exact existing duo PNG, no timeline animation; honor `prefers-reduced-motion`.

## Visual treatment

Pale `#F7F9FC` background, restrained blue `#4169E1`, slate typography `#172033`, white PIN panel with fine `#E5EAF1` border, 12–16px radii; no claymorphism or overpowering glass. On desktop, PIN as centered ~400px panel, optionally dog portrait in a separate neighboring decorative pane. On mobile, no tiny controls: keypad at least 44px high/touch target and portrait does not crowd entry. All interactions are accessible with visible focus and feedback. Avoid putting private app content behind translucent PIN overlay.

## Original image assets: MUST USE THEM

Use `duo/duo_welcome_01.png` for the primary intro fallback and original supplied animation `animations/splash-screen/max-badi_splash_intro_desktop_01.webp` and `max-badi_splash_intro_mobile_01.webp` for the three-second animated sequence. Use originals provided with `Max_Badi_Chibi_Asset_Pack_v1.zip` and its usage guide. Never regenerate, trace, crop ears/tails, recolor, or substitute generic dog stock/emoji. If the actual asset file isn't available, show an explicit `Missing original Max/Badi asset` slot and list missing filenames; don't pretend to have reused it.

## Frontend prototype behavior

React state machine: `splash → demoAuth or demoPin → plan/calendar`. Support skip, static fallback, 3-sec animation duration if asset present, and sample `wrong PIN`/`cooldown`/`recovery` actions. This is a **visual prototype and demo flow, not a security barrier**. Mock PIN intentionally does not unlock real secrets, and there is no real verification, service request, or vault protection. Keep hidden vault demo separate from app PIN demo.
