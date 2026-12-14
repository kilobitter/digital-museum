import * as THREE from 'three';
import { parseMuseum } from '../shared/validate';
import type { Museum } from '../shared/museum';
import { parseAt, type StartPose } from '../shared/startPose';
import { ZoneAudio } from './audio';
import { createDebugOverlay, debugEnabled } from './debug';
import { DesktopControls } from './desktop';
import { Player } from './player';
import { buildMuseumScene } from './scene';
import { PaintingStreamer } from './streamer';
import { FolderSourceError, openFolderSource, wantsFolderSource } from './folderSource';
import { SealedSourceError, openSealedSource, type SealedSource } from './sealedSource';
import { hideOverlay, setControlsHint, showAllowAccess, showError, showLoading, showStart, toast } from './ui';
import { XRLocomotion } from './xr';

const MUSEUM_BASE = './museum/';
let urlFor = (file: string) => MUSEUM_BASE + file;
let forgetPassword: (() => void) | null = null;

/** Plaintext `./museum/` only in the dev server (unless `?sealed`); everywhere else the sealed copy. */
function wantsSealed(): boolean {
  return !import.meta.env.DEV || new URLSearchParams(location.search).has('sealed');
}

async function fetchMuseum(): Promise<Museum> {
  let res: Response;
  try {
    res = await fetch(MUSEUM_BASE + 'museum.json', { cache: 'no-cache' });
  } catch (e) {
    throw new MuseumError('Could not load museum.json', [`Network error: ${String(e)}`]);
  }
  if (!res.ok) throw new MuseumError('Could not load museum.json', [`HTTP ${res.status} for ${MUSEUM_BASE}museum.json`]);
  let json: unknown;
  try {
    json = await res.json();
  } catch (e) {
    throw new MuseumError('museum.json is not valid JSON', [String(e)]);
  }
  const parsed = parseMuseum(json);
  if (!parsed.ok) throw new MuseumError('museum.json is invalid', parsed.errors);
  return parsed.museum;
}

class MuseumError extends Error {
  constructor(
    readonly title: string,
    readonly details: string[],
  ) {
    super(title);
  }
}

async function xrSupported(): Promise<boolean> {
  try {
    return !!navigator.xr && (await navigator.xr.isSessionSupported('immersive-vr'));
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  showLoading('Reading museum…');
  let museum: Museum;
  if (wantsFolderSource()) {
    // Preview from the folder the editor opened (desktop browsers with the File System Access API).
    const src = await openFolderSource(
      (name, grant) =>
        new Promise<void>((resolve) => {
          showAllowAccess(name, () => {
            // requestPermission has to start inside this click; the promise settles after the prompt
            void grant().then(() => {
              showLoading('Reading museum…');
              resolve();
            });
          });
        }),
    );
    museum = src.museum;
    urlFor = src.urlFor;
  } else if (wantsSealed()) {
    const src: SealedSource = await openSealedSource();
    museum = src.museum;
    urlFor = src.urlFor;
    forgetPassword = src.forget;
  } else {
    museum = await fetchMuseum();
  }
  document.title = museum.name;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    throw new MuseumError('WebGL is not available', [String(e)]);
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = false;
  renderer.xr.enabled = true;
  renderer.xr.setFoveation(1);
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 200);

  const audio = new ZoneAudio();
  audio.init(museum, urlFor);
  showLoading('Loading walls…');
  const built = await buildMuseumScene(
    museum,
    urlFor,
    Math.min(4, renderer.capabilities.getMaxAnisotropy()),
    () => {},
    { contactShadows: new URLSearchParams(location.search).get('shadows') !== '0' },
  );
  scene.add(built.group);
  const streamer = new PaintingStreamer(built.group, built.slots, urlFor, Math.min(4, renderer.capabilities.getMaxAnisotropy()));

  // `?at=x,y[,yaw]`: start there instead of at the spawn (the editor's "From here" button).
  let start: StartPose | undefined;
  let startOutside = false;
  const at = parseAt(location.search);
  if (at) {
    const b = built.bounds;
    if (at.x < b.minX || at.x > b.maxX || at.y < b.minY || at.y > b.maxY) startOutside = true;
    else start = { x: at.x, y: at.y, yawDeg: at.yawDeg ?? museum.settings.spawn.yawDeg };
  } else if (new URLSearchParams(location.search).has('at')) {
    console.warn('[museum] ignoring ?at: expected at=x,y or at=x,y,yaw in metres and degrees');
  }
  const player = new Player(camera, museum, built.bounds, start, built.inside);
  scene.add(player.rig);

  // Only what is needed around the spawn is loaded before the start screen; the rest streams while walking.
  {
    const head = player.headPlan();
    showLoading('Loading paintings…');
    await Promise.all([
      streamer.prime(head, (d, t) => showLoading(`Loading paintings ${d} / ${t}…`)),
      audio.prime(head),
    ]);
  }
  const desktop = new DesktopControls(player, renderer.domElement);
  const xr = new XRLocomotion(renderer, scene, player, museum);

  renderer.xr.addEventListener('sessionstart', () => {
    desktop.stop();
    hideOverlay();
    setControlsHint(null);
    xr.onSessionStart();
    void audio.start();
  });
  renderer.xr.addEventListener('sessionend', () => {
    xr.onSessionEnd();
    player.rig.position.y = 0;
    player.resetDesktopCamera();
    showStartScreen('VR session ended.');
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
  document.addEventListener('visibilitychange', () => audio.setPaused(document.hidden));

  const supported = await xrSupported();

  async function enterVR(): Promise<void> {
    void audio.start();
    try {
      const session = await navigator.xr!.requestSession('immersive-vr', {
        optionalFeatures: ['local-floor', 'bounded-floor'],
      });
      await renderer.xr.setSession(session);
    } catch (e) {
      console.warn('[xr] could not start session', e);
      showStartScreen(`Could not start VR: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const allWarnings = () => [...built.warnings, ...streamer.warnings, ...audio.warnings];

  function showStartScreen(message?: string): void {
    showStart({
      name: museum.name,
      warnings: allWarnings(),
      xrSupported: supported,
      message,
      onForget: forgetPassword ?? undefined,
      onVR: () => void enterVR(),
      onDesktop: () => {
        hideOverlay();
        desktop.start(); // requests pointer lock inside the click gesture
        void audio.start();
      },
    });
  }
  showStartScreen();

  const debugTick = debugEnabled()
    ? createDebugOverlay({
        renderer,
        residentPaintings: () => streamer.residentCount,
        totalPaintings: built.slots.length,
        decodedAudio: () => audio.decodedCount,
        totalZones: museum.zones.length,
      })
    : null;

  let last = performance.now();
  renderer.setAnimationLoop((time) => {
    const dt = Math.min(0.1, Math.max(0, (time - last) / 1000));
    last = time;
    try {
      if (renderer.xr.isPresenting) xr.update(dt, time / 1000);
      else desktop.update(dt);
      const head = player.headPlan();
      streamer.update(head);
      audio.update(head);
    } catch (e) {
      console.error('[museum] frame error', e);
    }
    built.sky.follow(camera);
    renderer.render(scene, camera);
    debugTick?.();
  });

  const initial = allWarnings().length;
  if (initial) toast(`${initial} media file(s) failed to load`, 4000);
  if (startOutside) toast('The start position in the address is outside the museum, so you start at the entrance.', 5000);
}

main().catch((e) => {
  console.error(e);
  if (e instanceof FolderSourceError) showError(e.title, e.details);
  else if (e instanceof SealedSourceError) showError(e.title, e.details);
  else if (e instanceof MuseumError) showError(e.title, e.details);
  else showError('Something went wrong', [e instanceof Error ? e.message : String(e)]);
});
