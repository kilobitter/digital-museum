# VR Museum checkpoint

Goal and scope: minimalist WebXR museum (Quest) + desktop blueprint editor; see SPEC.md.
Spec / plan: docs/agent-work/vr-museum/SPEC.md, briefs/T1.md, briefs/T2.md, briefs/T3.md, briefs/T4.md (ready, dispatch after T3 accepted)
Workspace and baseline: /Users/ghijs/development/Digital museum, T1 0b933bc, T2 d127856, T3 66d7ec7, T4 d788ba9, T5 f09c9fb, T6 a5eb929, T7 2a89933, T8 (next commit)
Routing: root Opus; builder Sonnet (user confirmed via /tasks, 2026-10-27)

## Accepted work and fixed contracts
- T21 accepted (0 corrections), 2026-12-14, on branch feature/outside (from main 70e9e38 = content + T19 windows merged into main, not pushed): no floor/ceiling outside the museum. Inside = enclosed by walls or covered by an area (areas block the outside flood, so an area over an entrance closes it); src/viewer/inside.ts; ceiling cells outside open; contact shadows cut outside; teleport/walk refuse outside; fallback (floor everywhere + warning) when the spawn is not inside. Headless renders; Quest unverified.
- T19 accepted (0 corrections), 2026-11-12, on branch feature/windows (from feature/shadows-preview-check): windows. `Wall.windows?: WallWindow[]` (id unique per wall, t/width/sill/height, glass?: true), src/shared/windows.ts, src/viewer/windowGeometry.ts (sill/lintel/jambs, one glass mesh), contact-shadow gaps, editor Window tool (O) with back-to-back partners, window selection/drag/inspector, paintings and windows block each other, doorway carries windows, Check window items. User decisions: per-window open/faint glass, clean cut, block + Check warns. Headless Brave renders + headless editor run; drag, inspector revert, Check click, height-break render and Quest unverified. Builder routing not confirmed via /tasks.
- T18 accepted (1 correction cycle), 2026-11-06, on branch feature/shadows-preview-check: ceiling fans at exposed corners and free ends, jamb strips, ceilingExtent (strips and fans stop only at a real ceiling edge or height change), no ceiling fan where a T15 header continues a wall. Rendered in headless swiftshader; no Quest measurement. Open, not fixed: thin dark 1 px lines along some walls also appear with `?shadows=0`, so they are not from the shadow mesh; one was confirmed in pre-T16 code, likely a seam between wall pieces.
- T17 accepted (0 corrections), 2026-11-06, on branch feature/shadows-preview-check (not merged): `?at=x,y,yaw` start pose (src/shared/startPose.ts, Player.start, xr.ts recentre), editor "From here" (src/editor/previewPose.ts), "Check" panel (src/editor/museumCheck.ts, CheckPanel.tsx), label layout moved to src/shared/labelLayout.ts. Browser-checked in a temp worktree; xr.ts and the failed-save notice have no runtime evidence. Check does not run from `npm run seal`. Builder routing not confirmed via /tasks.
- T16 accepted (1 correction cycle), 2026-11-06, commit 5c23729: contact shadows in one merged mesh (src/viewer/contactShadows.ts), `?shadows=0`. Depth bias -2/-2 kept on evidence: floor areas have factor -1, so a smaller factor makes floor strips vanish. Known: 1 px, about 4 level line at ceiling joints of inner corners. Rendered in headless swiftshader; no Quest measurement. Builder routing not confirmed via /tasks.
- T15 accepted (0 corrections; 2 small Opus cleanups), 2026-11-04, on branch feature/room-heights (not merged): door header. A ceiling step with a parallel wall touching its end is drawn in that wall's mesh (doorHeaderGeometry: face flush with the tall side, underside back to the step line, UVs continue the wall); steps with no wall keep the lower ceiling's finish. Headless Brave renders checked by eye; real museum and Quest unverified. Builder routing not confirmed via /tasks.
- T14 accepted (0 corrections; 2 small Opus wording fixes), 2026-11-04, on branch feature/room-heights (not merged): Area.roomHeight, src/shared/roomHeights.ts (per-side wall height profile), ceiling steps (decomposeCeiling.steps, stepQuad, uncoveredSteps), wallPieces with partial end faces, above-wall per side, imported rooms keep their height via the base area. Headless Brave renders checked by eye; editor UI, real-museum use and Quest unverified. Builder routing for T14 not confirmed via /tasks.
- T13 accepted (0 corrections), 2026-10-30: sealed publishing. scripts/seal.mjs (public/museum -> public/sealed, AES-GCM, PBKDF2 600k, AAD=path), viewer password screen + remember-on-device (src/viewer/sealed*.ts, mediaOpener.ts, keyStore.ts), build guard drops dist/museum, tests use src/shared/fixtures/sample-museum.json. Browser/Quest unverified. Pending user: choose password + npm run seal, git rm --cached public/museum, decide on history rewrite, push.
- T11 accepted (0 corrections): src/shared/zip.ts (store writer, store+deflate reader over Blob slices), importSource/importFlow/importMerge (re-id, dedupe by file+kind, keep-their-look base area, place right of host, select imported), Export .zip. Collaboration track complete; all browser UI unverified.
- T10 accepted (0 corrections): multiSelect.ts (box/shift/Ctrl+A, move, rotate [ ], duplicate, delete, batch wall finish, Include areas toggle), doorway.ts + Door tool (D). UI unverified in browser.
- T9 accepted (0 corrections; 2 small Opus fixes: upload URL from disk-backed file, 'Choose another folder' on invalid screen): hosted editor.html with File System Access folder store, MuseumStore abstraction, ?source=folder viewer preview, shared mediaFiles.ts. Browser behaviour unverified.
- Collaboration track (user-approved 2026-10-28): T9 hosted editor (done) -> T10 multi-select + group move/nudge/rotate 90/delete/duplicate/batch wall finish + Door tool -> T11 import (folder or .zip, re-id, keep their look, place right of host, select imported) + export .zip, no new deps, one-time copy.
- src/shared/museum.ts (data contract, orchestrator-owned)
- T1 accepted (1 correction) and committed 0b933bc: viewer, shared logic (validate/geometry/zones), sample museum. Not yet seen in a headset.
- T8 accepted: museum.ts v4 (Sky gradient/panorama, 'panorama' media, Area.openSky), sky sphere, ceiling decomposition (no ceiling offsets), Panoramas tab, sky settings.
- T7 accepted (1 correction): museum.ts v3 (floor/ceiling finishes, rectangular areas, v1/v2 migration), Areas editor layer with Fill room + stacking, world-aligned floor/ceiling textures, overlap-based stack levels.
- T6 resizable library grid; T5 library tabs; dca3523 dev plugin serves public/museum from disk (new uploads were 404ing).
- T4 accepted (1 correction): streaming viewer (paintings 15/20 m cap 70, audio 10/15 m cap 8), merged static meshes, ?debug overlay, bulk upload queue, filename parsing, library search/filter, fill wall, stress generator.
- T3 accepted (0 corrections), committed 66d7ec7: museum.ts v2 (labels on MediaItem, WallFinish, texture kind) + migration, wall textures, random hang, port 5317, README, Pages workflow.
- T2 accepted (1 correction) and committed d127856: editor.html (React+SVG), src/devserver/museumApi.ts dev API with loopback/header/Host/Origin guards.

## Active or unfinished work
- No builder running. Waiting on user: editor retest, Quest test, decision on committing museum content, GitHub repo + push.
- User's real museum in public/museum/museum.json (v1, uncommitted, sha d2a5e2da…); backup in session scratchpad user-museum-before-T3.json.

## Verification and blockers
- 2026-10-27 user desktop check of viewer: renders well, work labels correct. Audio zones and wall collision confirmed working on desktop. XR untested.

## Next actions
User tries windows on branch feature/windows (editor: Window tool O; viewer: open and glass windows).
User tries T16/T17 on branch feature/shadows-preview-check -> Quest test, comparing `?shadows=0` -> user decides on merging to main (a push to main deploys).

## Standing user authorizations
- Build the full scope in SPEC.md.
- Commit locally after each accepted phase (2026-10-27). No push/deploy without asking.
- Decisions 2026-10-27: random painting chosen at placement time; wall finish whole-wall; hosting GitHub Pages.
- Scale 2026-10-27: ~400-500 paintings, ~90 short MP3/M4A loops. Metadata via filename 'Artist - Title.ext' + typing in editor. Stay on GitHub Pages (~150 MB images at 1600 px); R2 only if outgrown.
