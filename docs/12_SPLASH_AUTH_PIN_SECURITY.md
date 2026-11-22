# 12 — Polished splash, real authentication, app PIN and hidden vault

This phase moves beyond the earlier mock-only frontend. **Never claim security from a keypad UI alone.** The React screens must connect to a real, validated authentication/session/lock mechanism before private records are accessible.

## Splash screen — signature visual

- Desktop 1440px and mobile 390px, pale `#F7F9FC`, restrained royal blue `#4169E1`, dark slate `#172033`, generous whitespace and high accessibility.
- Real existing `duo/duo_welcome_01.png` fallback image; use existing supplied 3-second WebP desktop/mobile splash animations when available; don't regenerate art. Honor `prefers-reduced-motion` using static artwork. Include `Skip intro` visible and keyboard accessible.
- Hero text: **A little more space for what matters.** Supporting line: *Plan your day. Make room for your dreams.* Editable wordmark outside image. Thin progress indicator and calm transitions. No five-column dashboard behind splash.
- When no original asset exists, show explicit missing asset slot and report the missing path; keep safe static branded layout, not substitute dog artwork.

## State machine (actual auth state controls routing)

```text
App launch
   -> Splash (skip / complete)
   -> check verified session and configured device lock
      -> No valid session: Welcome -> Sign In / Register
         -> email verification if available -> PIN enrollment (when requested)
         -> Plan/Calendar
      -> Valid session + configured PIN: PIN Unlock
         -> Plan/Calendar or safely restored prior route
      -> Session expired: Sign In (keep private content hidden)
      -> Offline: only show previously authorized cached data if genuinely protected
```

Six-digit PIN setup, confirmation, masked entry, desktop keyboard, touch 3x4 keypad, backspace, wrong PIN, retry cooldown/lockout, forgot/recovery, auto-lock on return/inactivity, visible error and accessibility announcements. Password reset/verification email flows require a real configured email provider; if unavailable, do not claim mail sent.

## Security architecture

- Actual authentication should use a maintained server-side or provider-managed solution with sessions (HTTP-only secure cookie or equally safe verified mechanism). Investigate Neon Managed Auth/Better Auth under Free, verifying that integration fits existing stack. Otherwise use a maintained auth stack; avoid writing password crypto by hand.
- Account email unique, verified where required, password hashed by mature auth library, login throttled, session revocation on logout and device management. Never persist passwords or access tokens in browser localStorage.
- Startup PIN: a six-digit value has low entropy and **cannot alone secure cloud content**. Treat as a secondary session lock with server/device verification, strong attempt/rate limits, recovery; enforce backend session on every API read. PIN never unlocks an expired cloud session, and must not be stored in plaintext/client localStorage. For device-level offline protection, use reviewed secure platform storage/web crypto with limitations noted, or disable offline private unlock; do not invent secure storage.
- App PIN and hidden vault's PIN/verification are distinct. Clearing app lock NEVER unlocks vault automatically.

## Hidden Accounts vault (strict gating)

- Entry shortcut: five intentional clicks/taps on logo; add accessible keyboard way defined in private help. It reveals **unlock flow only**, not secrets. Not in normal navigation/search/assistant/calendar/notifications.
- Extra vault PIN + **fresh email verification or equivalent verified second factor**; require server-side checks with TTL, cooldown, throttling, session binding. This is a design requirement; if provider not yet configured, vault remains inaccessible and no real credentials can be stored.
- All vault item secrets encrypted server-side using modern authenticated encryption, separate secret key management, rotate keys/recovery policy and strict per-owner read/write auth. Do not use plain reversible homemade encoding, base64 as encryption, or keep master key in React or Neon row.
- UI: masked passwords; deliberate reveal requiring verified session; auto-remask; copy with confirmation that doesn't echo secret; clipboard-clearing claims only when supported; edit/delete with confirmation and audit metadata. Never put actual secrets in fixture files or client logs.
- AI cannot access vault under any mode; disabling assistant display is not enough without server context filtering.

## Verify actual flows

- New user sign-in flow, invalid email/password error, first verification pending, successful session, server-gated Plan data, PIN enroll and unlock, wrong code cooldown, session expiry, logout, fresh session restart, no private content behind lock.
- Other account cannot read user A's records even by guessing URLs.
- Vault secrets impossible to retrieve without stronger separate gate; if blocked, **cannot enter real secrets at all**.
