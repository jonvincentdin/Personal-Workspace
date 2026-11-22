# 10 — Dedicated document editors, files and provider storage

**Rule:** The existing UI must use a true separate route, toolbar and data model for each format. Keep one shared outer document-tab shell, not one editor with a different extension badge. Preserve original file bytes and use explicit Save a Copy/Export whenever import-export compatibility is imperfect. Use only verified free/open-source libraries compatible with the repo.

## Format chooser before creation

`Notes Library -> New -> Type chooser -> Name + destination/template -> Correct editor`.

Cancel at type chooser = **no empty file created**. Existing file open checks declared/validated MIME/extension/content and opens matching editor *without chooser*. Unsupported/corrupt file shows safe preview/download/Open Original, not silent conversion.

## Editor requirements

| Editor | Editing surface + controls | Persistence / integrity boundary |
|---|---|---|
| Personal Note (app-native) | Structured rich text: headings, B/I/U/strike, highlighting, color, lists, checklist, table, links, quotes, indent, images with caption/alt, undo/redo, search/replace, outline/tags. | Store structured document with versioning + private image attachments. App-native format distinct from DOCX/TXT. |
| DOCX Word | Paged document with margins, zoom, header/footer/page numbers affordance, image/table/paragraph formatting, compatibility indication. | If chosen free editor cannot round-trip all Word features, show warning and preserve original as download/Save a Copy. Do not claim full MS Word fidelity. |
| XLSX Workbook | Spreadsheet grid, row/col headers, active cell, name/formula bar, multiple sheet tabs, formulas/format, selection, sort/filter, freeze panes, undo. | Unsupported formulas/macros preserved where possible or warn; original remains intact. Mobile scrolls grid within viewport, not page-wide overflow. |
| TXT Plain Text | Monospace optional, raw text, wrap, line numbers optional, find/replace, counts, encoding/line ending, save. | **NO** rich text, color, tables or embedded images. Text bytes/encoding handled explicitly. |
| MD Markdown | Source editor, Preview, desktop split, syntax highlighting, code/tables/links/images, source persists. | Export keeps raw MD and clearly handles linked media. No Memoria MMD renderer/style, excluded. |
| CSV/TSV | Simple one-table grid, import/delimiter preview, editable rows/columns, sort/filter, export, value types. | Never pretend formatting, macros or multiple XLSX sheets are preserved in CSV. Warn on flattening. |
| JSON/Code | Source editor with syntax highlighting, indentation, bracket matching, line numbers, JSON validate, search. | Safe text storage; never execute arbitrary imported HTML/JS/JSON as code. |
| PDF Reader/Annotation | Page thumbnails, zoom, search, highlight/comment/annotation tools, export copy. | **No** promise of unrestricted PDF text/layout editing; annotations saved separately or exported with verified engine. |
| Image Workspace | Zoom/rotate/crop/annotations, undo, original vs edit compare, save copy. | Original preserved, new edited copy explicit. |

## Document tab shell

Filename + type badge, origin (App Drive/import/linked), owner permissions, open tabs and close, per-tab selection/cursor/scroll, undo history, dirty/saving/saved-local/saved-server/pending-upload/conflict, Save/Save As/Download/Export, version history and safe return to prior folder. Reopen already-open doc -> focus existing tab. Mobile -> full-screen editor and open-documents switcher. Editor-specific toolbar appears only for applicable types.

## Save behavior

- Autosave local draft for recoverability (never claim cloud success early). On server Save, verify version and return canonical ID/new version; optimistic concurrency conflict -> compare/keep local/keep server/save both.
- MIME, size, extension and file signatures validated; don't trust extension alone.
- Private object store for binary bytes and uploaded images; database keeps ID, owner, folder, type, size, checksum, version pointers and metadata. Never generate public URLs that reveal private documents. If object storage isn't configured, implement safe local development storage with server auth or mark private cloud upload blocked.
- Importing existing file always preserves original until explicit overwrite with verified compatibility. Use a copy-on-write default for external provider originals.

## App Drive semantics

- App Drive = user's private cloud storage inside the application; NOT a mounted physical C:/ drive or browsing the whole user's local computer.
- Browser file picker imports selected device file **copy**. Drag-drop multiple, progress, cancel, retry, name collisions, folders, quota, download, selected-items ZIP.
- Offline pending upload is clearly distinct from saved to Neon/cloud storage. Files not locally cached cannot download while offline.
- Move to Google Drive or copy uses explicit destination, permissions, completion verification and source deletion only on requested Move after confirmed destination success.

## Google Drive and Notion

Google Drive only lists specifically authorized/selected files initially (Picker/scope as allowed), offers Import Copy and Open Original; permissions and account identity displayed. Notion initially selected-page import/copy + Open in Notion, not third primary drive or universal live writeback. Provider account tokens live encrypted server-side, never in React source. Without configured credentials/scope show setup-not-available.

## Required editor acceptance tests

1. New Personal Note, DOCX, XLSX and TXT each open a distinct correct toolbar and save to correct content type.
2. Opening existing files correctly routes by type, without chooser.
3. Switching tabs preserves dirty data/selection; closing dirty doc prompts; restore/open returns correct content.
4. Editing offline marks local pending rather than server saved; reconnect/manual sync rules respected.
5. XLSX unsupported formula or DOCX unsupported feature doesn't silently disappear after save without warning.
6. Image upload to Personal Note attaches actual image ID, with alt text; TXT rejects image insertion.
7. Each editor mobile screen remains usable; spreadsheet viewport scrolls internally.
