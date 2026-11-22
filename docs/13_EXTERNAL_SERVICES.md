# 13 — External integrations, free-only constraints and honest status

Neon is the database for first-party records; **it is not automatically a Gmail provider, Google Drive clone, AI model, email-sending service, or always-on native reminder engine**. Integrations need their own provider configuration, consent, backend token security and possibly verification. The agent must not silently substitute another provider, connect a random account, or activate paid offerings.

## Gmail read-only across multiple accounts

- Each account uses independent Google OAuth authorization with the minimum permitted read-only scopes. Provider consent is explicit; never collect Gmail passwords. Google may require restricted-scope verification or other policy steps before production use; document those blockers.
- UI: All Inboxes, account-specific mailbox, Unread, Attachments. Thread list -> detail. Readonly by contract: no send/compose/delete/archive/mail-label writes; opening thread must not falsely change Gmail unread status.
- Backend: token refresh encrypted/secured, request permissions, account-isolated queries and caches; revoke/disconnect removes auth and protected cache according to policy.
- Without verified OAuth app: label **Not connected / setup required** or **Sample messages** if mock; never display a fake connected badge.

## Google Drive selected-file integration

- Start with user-selected files scoped via Google Picker/appropriate permissions. Allow `Import Copy` to App Drive, `Open in Google`, download preview, reconnect/disconnect and read-only permission labels.
- Explicit distinction: provider-owned original, linked metadata pointer, imported editable app copy. No universal two-way edit/writeback claim. Never browse physical device folders without user-selected picker.
- Files uploaded to App Drive need private byte storage; Neon relational records alone aren't sufficient to deliver attachments.

## Notion

- Initially import selected page as app copy and Open in Notion. Later synchronization/writeback requires separately validated provider features; don't design a third primary drive or claim universal live editing.

## Notifications and vibration

- In-app notification drawer is first-party and database-backed when available. Browser Notification API/Push permissions, service workers and platform restrictions must be handled honestly.
- Guaranteed closed-app scheduled offline vibration is **not available cross-platform from plain React/Vite web code**. That capability later needs a supported native wrapper (e.g., Capacitor) and OS permissions/restrictions. Do not add a native app now unless user explicitly asks and accepts architecture change.

## AI models

- Baseline is free deterministic assistant intent parser + action proposals. Optional local Ollama adapter when installed/authorized; check local availability. Do not silently use paid API, hosted trial or billed AI gateway.
- Never send all mailbox/document contents or secrets to external models; minimize explicit user-approved context.

## File/object storage

- Investigate whether **Neon Object Storage Free** fits private user files and server-side signed access. Verify real limits and whether use requires any paid setup; otherwise safe local dev storage behind API and clear `cloud files not configured` UI. Large binary bytes shouldn't be embedded in primary Neon application tables.
- Validate upload mime/signature/size, authorize all downloads, use signed access with expiry, prevent path traversal, enforce quota.

## User action blockers (be specific)

Owner may need to approve browser auth to Neon CLI, provider OAuth registration/consent, verified email sender configuration, or device permissions. Ask for the **minimum safe owner action** when blocking; don't request pasted passwords, connection URI, Google client secrets or PIN in a chat. Keep implementing independent features. Every incomplete integration must be marked `BLOCKED_EXTERNAL` in feature audit and displayed truthfully.

## Free-only restriction

Only licenses/services that remain usable at $0 with no credit card, paid credits, paid trials, subscription or automatic upgrade. Check current availability/limits before provisioning and prefer audited open-source libraries. No hidden purchases in code-generated workflow.
