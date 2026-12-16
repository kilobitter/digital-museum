# VR Museum

A small virtual museum you build in a browser editor and walk through on a desktop or a Meta Quest
(WebXR). You draw rooms on a blueprint, hang paintings, set wall finishes and place looping audio
zones. The result is a static site that can be hosted on GitHub Pages.

## Requirements
- Node.js 20.19 or newer (LTS) and npm
- A desktop browser for editing; Chrome or Edge recommended
- Optional: a Meta Quest on the same Wi-Fi for previewing

## Install
```
npm install
```

## Editing
```
npm run dev
```
Then open **https://localhost:5317/editor.html** and accept the self-signed certificate warning.
On `localhost` the dev server's own write API saves straight into `public/museum/` (it refuses other
machines). Add `?folder` to the address to try the collaborator flow below instead. Port 5317 is fixed
on purpose: if it is taken, the server stops instead of quietly picking another port.

- The museum lives in `public/museum/museum.json`, its images and audio in `public/museum/media/`.
  The editor saves there automatically (and with Ctrl/Cmd+S).
- The media library has four sections: **Paintings**, **Textures** (wall, floor and ceiling finishes), **Panoramas** (sky images) and **Audio**.
  Add files with the section's Add button or by dropping them on it. Paintings are resized to 1600 px
  (longest side, JPEG), textures to 1024 px, panoramas to 4096 px (JPEG, quality 0.85). You can drop or pick hundreds of files at once: they upload
  three at a time with an "n / total" counter, one failing file never stops the rest, and files already
  in the library are skipped (same original name and a known, equal size).
- **Filename convention** for paintings: `Artist - Title.jpg` fills the artist and title automatically
  (`_` counts as a space, extra spaces are ignored, the first ` - `, ` – ` or ` — ` splits; a hyphen
  without spaces, as in `Jean-Luc`, does not). `Sunrise.jpg` becomes the title "Sunrise" with no artist.
- The Paintings library has search (title, artist, file name), an All / Hung / Unhung filter and counts.
- **Fill face with random paintings**: select a wall, open the section in the inspector, choose face,
  width, gap and centre height. It hangs as many paintings as fit evenly (unhung ones first) as one
  undo step. It refuses when that face already has works.
- Title, artist and description belong to the painting, not to one place on the wall.
- **Show label** in a work's inspector turns its label off or on. It belongs to that place on the wall, so a
  painting hung twice can have a label on one copy only. Select several paintings to change them together. With
  the label off, the title, artist and description fields are hidden too; the text is kept for when you turn it
  back on. The Check button leaves out hidden labels and their missing artists.
- **Random painting** hangs an unhung painting (random) on each click; "Pick another" in a work's
  inspector swaps it.
- **Wall preview**: selecting one painting shows a small window at the top right of the blueprint, looking
  straight at a wall, to true scale: the wall top and floor, the painting and its centre point. It follows the
  room height on the side the painting hangs on and turns red when the painting reaches past the wall. It shows
  height only: the painting is always drawn in the middle, whatever its position along the wall.
- Walls use the default finish from the museum settings, or their own (colour, or texture times
  colour, tiled at a size in metres). A wall finish can also be a vertical **Gradient** (bottom colour at
  the floor to top colour at the wall top, no rotation); floors and ceilings have no gradient.
- **Floors and ceilings**: the museum settings hold a default floor finish and ceiling finish (colour,
  or texture times colour, tiled at a size in metres). Floor and ceiling textures are aligned to the
  world origin, so neighbouring surfaces with the same finish continue seamlessly. The visitor view only
  draws a floor and ceiling inside the museum: a spot counts as inside when walls enclose it or an area
  covers it (any kind of area, so an area also closes a gap in the walls). Everything else is outside, with
  no floor or ceiling, so the sky shows through windows, and visitors cannot walk or teleport there. If the
  spawn point is not inside, the viewer falls back to a floor and ceiling everywhere and warns about it.
- **Areas** are rectangles that override the floor and/or ceiling finish inside them. They live on their
  own editing layer so walls never get in the way: press `A` (or click the layer button at the top of
  the toolbar) to switch between **Build** (walls, works, zones, spawn) and **Areas**. On the Areas layer
  walls and works are dimmed and locked; on the Build layer areas are faint and locked.
  - Tools: Select (move, drag a corner to resize, Delete, Ctrl/Cmd+D duplicates), Rect (drag; edges snap
    to the grid and to wall centre lines within 0.3 m) and **Fill room** (click inside a room: the area
    covers the rectangle bounded by the nearest walls in the four directions, ignoring doorway gaps;
    nothing is made when a side is open).
  - Stacking: later areas sit on top of earlier ones. Use Bring forward / Send backward / To front /
    To back in the area inspector. In the visitor view each overlapping floor level is 1 mm higher, and
    all areas with the same finish are merged into one mesh, so area count does not add draw calls
    (only distinct finishes do). Ceilings are not layered: the viewer cuts the ceiling into a flat grid
    along the area edges and the top-most area with a ceiling finish or open sky wins in each cell.
  - Each area has a **Floor** (optional finish) and a **Ceiling** choice: **None** (the area does not
    touch the ceiling), **Finish** (its own ceiling finish) or **Open sky** (no ceiling there). An area
    needs at least one of floor, ceiling finish or open sky. Open-sky areas are drawn with a blue hatch
    on the blueprint and tagged `O` (for example `F+O`).
  - Ceiling settings only show when the ceiling is switched on in the museum settings.
  - **Room height**: tick it to give an area its own height (the museum setting "Default room height"
    applies everywhere else). The ceiling there sits at that height and walls follow the rooms on both
    sides: a wall reaches the taller of the two, and one wall that crosses several areas changes height
    along its length. Where two ceilings of different height meet, a vertical strip closes the gap
    (it is skipped where a wall already covers it, and next to open sky or when ceilings are off, since
    there is no ceiling to close). Above a doorway the strip continues the wall (same finish, flush with
    its face on the tall side); a strip with no wall next to it has the lower ceiling's finish. Under
    open sky, or with ceilings off, the height only sets the walls. Like the finishes, the top-most area
    with a room height wins where areas overlap. An area's blueprint tag includes its height (for example
    `F+C+5 m`), and an area with only a height is grey on the blueprint.
    Paintings keep their absolute height; the editor warns when one reaches above the room on its side
    of the wall.
- **Sky**: set in the museum settings. It is what you see beyond the walls and through open-sky areas.
  - *Gradient*: three colours (top, horizon, bottom), blended smoothly around the horizon.
  - *Panorama*: an equirectangular image from the Panoramas tab, plus a rotation (-180 to 180 degrees,
    clockwise seen from above; 0 puts the image centre straight up the blueprint). The image should be
    **2:1** (the editor warns otherwise) and is resized to at most **4096 px**. Good free sources:
    [Poly Haven](https://polyhaven.com/hdris) HDRIs, which are CC0. Download the tonemapped **JPG**
    (not the .hdr/.exr), 4k is plenty. If the panorama file is missing the viewer falls back to the
    default gradient and shows a warning. The sky is not lit or fogged and does not move when you walk.
  - The lighting inside the museum is the same everywhere, so a very bright or dark panorama does not
    change how open areas are lit.
- **Stacked paintings**: several paintings can hang on the same spot, for example one above the other. They
  look like one line on the blueprint, so clicking there again selects the next one, from the highest down, and a
  message says which one you have. Drag to move the one that is selected; a drag never changes the selection.
- **Selecting many things** (Select tool): drag on empty canvas to draw a selection box (everything fully
  inside is selected; Shift adds to the selection), **Shift+click** adds or removes one item, **Ctrl/Cmd+A**
  selects everything on the current layer, Esc clears. On the Build layer the box picks walls, paintings,
  zones and the spawn point, and, with the **Include areas** option (on by default, remembered), areas.
  On the Areas layer it picks areas only. To pan, use the **Hand** tool (`G`, on both layers), Space+drag
  or the middle mouse button.
  - With several items selected, drag any of them to move the whole group (snapped to the grid, one undo
    step); the arrow keys nudge by one grid step (Shift: five; a run of nudges is one undo step).
    Paintings move and turn with their walls. Walls that were joined to a moved wall but are not
    selected stay behind (they detach).
  - **`[`** rotates the selection 90 degrees counter-clockwise and **`]`** clockwise (about the centre of
    the selection, kept on the grid; the spawn point turns to face accordingly). Also works for a single
    wall, zone or area. **Ctrl/Cmd+D** duplicates (one metre down and right, snapped), **Delete** deletes.
    The panel for a multi-selection has the same buttons, a count per kind and a finish editor that
    applies to all selected walls.
- **Door tool** (`D`): hover a wall to see the doorway (width set in the tool's panel, 0.5 to 4 m, default
  1.2 m), click to cut it. The wall is split in two (finish kept); a leftover piece under 15 cm is
  removed. **Paintings in the doorway are taken down** (the editor says how many); use Undo if that was a
  mistake. Zones and areas are not changed.
- **Window tool** (`O`): hover a wall and click to cut a window through it, through back-to-back walls of
  neighbouring rooms too. Set its width (0.3 to 6 m), sill (height of its bottom edge) and height in the
  tool's panel, and choose an open hole or a faint glass pane. The cut is clean (no frame): the wall's
  finish wraps into the opening. A window is selected by clicking inside its opening, dragged along its
  wall, and edited or deleted in the inspector. It cannot cover a painting (on either face of that wall) or
  another window, and a painting cannot be hung, moved or resized over one; **Check** reports any overlap
  that still exists in an older file. Windows are for looking through: visitors still cannot walk through
  them, and they let in no light. A doorway cut through a wall takes the windows on either side along and
  removes any in the gap.
- **From here ↗** (top right, next to Preview) opens the viewer where you are working instead of at the
  start point: in front of the selected painting (facing it), in the middle of the selected audio zone or
  area, or, with nothing selected, in the middle of the blueprint view facing up. Changes that are not saved
  yet are saved first, so the viewer shows them. The position travels in the address as `?at=x,y,yaw`
  (plan metres and degrees as for the spawn point; `?at=x,y` keeps the spawn's direction), which is also a
  handy link to one spot. On a sealed site the visitor still needs the password. A position outside the
  museum is ignored with a message, and one inside a wall is moved out of it. It combines with `?debug`,
  `?shadows=0` and `?source=folder`.
- **Check** (top bar) lists what would go wrong for visitors, worst first: rooms and audio zones nobody can
  walk to, doorways too narrow to walk through (a gap needs to be wider than the wall thickness plus
  0.5 m, so 0.7 m by default), labels that stick out past their wall or run into another one, paintings
  and labels that overlap, windows that overlap paintings, labels or each other, windows that open onto the back
  of a wall, and paintings without an artist. Click an item to see it on the blueprint.
  The check assumes walking from the start point (on desktop, and with smooth walking in VR; teleporting
  can get through a gap that is too narrow to walk), and it only reports: nothing is changed. It runs
  when you click it, says when the museum has changed since, and is not part of `npm run seal`.
- Older `museum.json` files (format v1, v2 and v3) are upgraded automatically the next time they are saved.
- `node scripts/make-sample.mjs <outDir>` writes a sample museum (with a small open-sky courtyard) to a folder of your choice. It refuses
  to overwrite `public/museum` unless you pass `--force`.

The visitor view is `https://localhost:5317/` (the Preview button in the editor).

## For collaborators
You can build your own museum without installing anything. You need **Chrome or Edge on a laptop or
desktop computer** (Safari, Firefox, phones and tablets do not work; in Brave, first enable
`brave://flags/#file-system-access-api`).

1. Open the editor link you were given (it ends in `/editor.html`).
2. Make a new, empty folder on your computer, for example `My museum`.
3. Click **Open museum folder** and pick that folder. The editor creates your museum there.
4. Draw rooms, add paintings and sounds, and hang them. Everything saves into the folder by itself
   (also with Ctrl/Cmd+S). Nothing is uploaded to the internet.

Where your files live: `museum.json` (the plan) and a `media` folder (your images and audio) inside the
folder you picked. **Keep that folder**: it is your museum. Next time, open the editor and click
**Reopen "My museum"**, then allow access when the browser asks.

- **Preview** (top right) opens your museum in the walkable viewer in a new tab. It reads your folder
  directly, works on a computer only (not in a headset), and asks once to allow access.
- **Sending it to someone**: zip the whole folder and send the zip. They can unzip it and open it in the
  editor, or copy its contents into `public/museum/` of this project.
- Use **one folder per museum**. Use **Switch folder** in the top bar to change museums.
- Do not edit the same folder in two tabs, and do not edit `museum.json` by hand while the editor is
  open. If the file changes behind the editor's back (another tab, a sync program such as Dropbox or
  OneDrive, copying files in), saving pauses and you choose **Reload from folder** or **Overwrite**.
- Only `museum.json` and the `media` folder inside your folder are ever touched.

## Combining museums
Collaborators each build a museum in their own folder (see "For collaborators") and send you the folder
or a .zip of it. You put them together in your own museum:

1. Click **Import museum...** in the top bar and choose **From a folder...** or **From a .zip file...**
   (a zip made with "Compress" on a folder works, also when it holds one wrapping folder). Tick
   **Only bring media that is used** to leave out library files that are not hung or used anywhere.
2. The editor copies their walls, paintings, audio zones, floor/ceiling areas and files into yours. The
   copy lands to the right of your current museum and is already selected.
3. **Place it**: drag the selection, use the arrow keys, and press `[` and `]` to rotate. Then use the
   **Door** tool to cut a doorway where their rooms should connect to yours.

What is kept from each side: from **your** museum the name, wall thickness, grid, default room height,
default finishes, sky, start point and ceilings. From **their** museum the plan and the look: walls without
their own finish get their default wall finish, and when their floor, ceiling or room height differed (or
they had no ceilings) an area named "<their name> (base)" is added over their rooms so it looks the same;
their rooms keep their height through its room height. A note lists anything that did not fit, such as
paintings taller than their room or files missing from their folder.
Their sky and start point are not used.

Importing is a one-time copy: nothing stays linked to their folder (which is never written to), and
importing the same museum again makes a second, independent copy. Undo removes an import from the plan;
the copied files stay in your library as unused media.

**Export .zip** (top bar) downloads your whole museum, `museum.json` plus all media, as one zip you can send
to someone, who can import it the same way.

## Previewing on a Quest
Run `npm run dev` and open the **Network** URL it prints (for example `https://192.168.x.x:5317/`) in the
Quest browser, on the same Wi-Fi. Accept the certificate warning, then press **Enter VR**. The editor is
not meant to be used from the headset.

## Controls
- Headset: left stick = smooth walking (on by default), right stick forward = teleport, right stick
  sideways = snap turn, left X button = switch smooth walking off (teleport only) and back on. Hold either trigger for 5 seconds to go back to
  the start point (a countdown shows after 1 second; letting go cancels it).
- Desktop: WASD or arrow keys to move, mouse to look (click to capture the mouse, Esc to release).

## Content guidance
- Prefer **mp3 or m4a** over wav: wav files are large and slow to load on a headset. Keep each audio
  loop **under 2 minutes**: it is decoded to raw samples while you are near it (about 10 MB per
  minute of stereo audio).
- Paintings are resized on upload (1600 px, JPEG), so very large originals are not needed.
- Rough storage: a painting is about 250-500 KB, so 500 paintings are roughly 125-250 MB; 90 loops of
  2 minutes at 128 kbps are about 2 MB each, roughly 180 MB. About 0.4 GB in total, well under the
  **1 GB** a Pages site should stay below (GitHub rejects single files over **100 MB**).

## Large museums on a headset
The viewer streams: paintings load within about 15 m of the visitor and are released beyond 20 m (at
most 70 at once), audio loops are fetched and decoded within 10 m of a zone and released beyond 15 m (at
most 8 at once). Frames and walls are merged into a few draw calls, so memory and draw calls stay
bounded however many works there are. Paintings far away show as a solid dark rectangle until they
stream in.

Add `?debug` to the viewer URL (for example `https://localhost:5317/?debug`) to show an overlay with
draw calls, triangles, GPU textures, resident paintings and decoded audio zones.

Soft shadows along wall joints (where walls meet the floor and the ceiling, at free wall ends and
around corners) and behind frames are faked with one merged mesh: one extra draw call, no textures,
no real-time lights. Add `?shadows=0` to the viewer URL to leave them out, for comparing or for
measuring on a headset.

To stress-test, `node scripts/make-stress.mjs <outDir>` writes a museum with 90 rooms, 500 works and 90 zones
into a folder of your choice (it refuses to write into `public/museum`). It includes a few open-sky courtyards.

## Publishing with a password
The GitHub repo and the Pages site only ever hold an **encrypted** copy of the museum. The plaintext
stays in `public/museum/` on your computer (it is in `.gitignore`); the editor, the dev server, the
folder flow and zip import/export keep working on it as before.

1. `npm run seal` encrypts `public/museum/` into `public/sealed/`. It asks for the password (hidden, twice
   the first time, at least 12 characters), or reads it from the `MUSEUM_PASSWORD` environment variable.
2. Commit and push `public/sealed/`. Run `npm run seal` again after every editing session; files that did
   not change stay byte-identical, so git only sees what changed.
3. Visitors open the site, type the password and the museum decrypts in their browser, one file at a time,
   just before it is used. Nothing is sent to a server.

- **Changing the password**: `npm run seal -- --rekey` (new salt, everything re-encrypted). Sealing with a
  wrong password changes nothing and says so.
- **Remember on this device**: the password screen has a checkbox. It keeps a key (not the password) in the
  browser; the start screen then offers **Forget password on this device**. After `--rekey`, remembered
  keys stop working and the password is asked again.
- **Testing locally**: `npm run dev` and open `https://localhost:5317/?sealed` (without `?sealed` the dev
  server shows the plaintext), or `npm run build && npm run preview`.
- `npm run build` removes `dist/museum`, so the plaintext can never end up in the published site, and warns
  when `public/sealed/` is missing.

Honest limits:
- There is **one shared password**. Anyone who has it can open the museum and save the pictures and sounds.
- Pick a **long passphrase**: someone who downloads the encrypted files can guess passwords offline at their
  own pace. The key derivation is slow on purpose, but a short password will still fall.
- File names, the number of files and their sizes are visible to everyone; the content is not.
- Content that was committed before you started sealing **stays in git history** and in any clone or fork.
  Treat it as public, or start a fresh repository.
- `public/museum/` is no longer in git, so **back it up yourself** (for example with Export .zip).

## Deploying to GitHub Pages
1. Create a GitHub repository and push this project to its `main` branch, including `public/sealed/`
   (see "Publishing with a password"). The plaintext `public/museum/` is not pushed.
2. In the repository: **Settings > Pages > Source: GitHub Actions**.
3. Every push to `main` runs `.github/workflows/deploy.yml` (tests, build, deploy). The site appears at
   `https://<user>.github.io/<repo>/`. The build uses relative paths, so the sub-path works.

The published site contains the viewer (`index.html`, which asks for the password and shows
`public/sealed/`) and the editor (`editor.html`). On the published site the editor always uses the folder
flow described under "For collaborators": it never writes to the site itself. The dev write API exists
only in `npm run dev`.

## Scripts
- `npm run dev`: dev server with the editor
- `npm test`: unit tests
- `npm run seal`: encrypt `public/museum/` into `public/sealed/` (see "Publishing with a password")
- `npm run build`: type-check and build the static viewer and editor into `dist/`
- `npm run preview`: serve `dist/` locally
