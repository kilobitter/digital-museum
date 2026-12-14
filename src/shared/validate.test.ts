import { describe, expect, it } from 'vitest';
import { defaultMuseum, parseMuseum } from './validate';
import sample from './fixtures/sample-museum.json';

type Any = Record<string, any>;
const base = (): Any => ({
  version: 4,
  name: 'T',
  settings: { wallHeight: 3, wallThickness: 0.2, gridSize: 0.5, ceiling: true, wallFinish: { color: '#ffffff', tileSize: 1 }, floorFinish: { color: '#e6e3dd', tileSize: 1 }, ceilingFinish: { color: '#ffffff', tileSize: 1 }, sky: { kind: 'gradient', top: '#8fb8de', horizon: '#eef2f5', bottom: '#d8d4cc' }, spawn: { x: 0, y: 0, yawDeg: 0 } },
  walls: [{ id: 'w1', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }],
  works: [{ id: 'k1', mediaId: 'i1', wallId: 'w1', side: 1, t: 1, centerHeight: 1.5, width: 1 }],
  zones: [{ id: 'z1', name: 'z', mediaId: 'a1', shape: { kind: 'rect', x: 0, y: 0, w: 2, h: 2 }, volume: 0.5, fade: 1 }],
  areas: [],
  media: [
    { id: 'i1', kind: 'image', file: 'media/a.jpg', name: 'a.jpg', width: 100, height: 50, title: 'a', artist: 'b' },
    { id: 't1', kind: 'texture', file: 'media/t.png', name: 't.png', width: 64, height: 64 },
    { id: 'a1', kind: 'audio', file: 'media/b.mp3', name: 'b.mp3' },
  ],
});
const errorsOf = (m: unknown): string[] => {
  const r = parseMuseum(m);
  return r.ok ? [] : r.errors;
};
const expectError = (m: unknown, fragment: string) => {
  const errs = errorsOf(m);
  expect(errs.some((e) => e.includes(fragment)), `${fragment} in ${JSON.stringify(errs)}`).toBe(true);
};

describe('work.hideLabel', () => {
  const works = (m: Any) => {
    const r = parseMuseum(m);
    if (!r.ok) throw new Error(r.errors.join());
    return r.museum.works;
  };
  it('keeps true, and leaves the field out when absent or false', () => {
    const on = base(); on.works[0].hideLabel = true;
    expect(works(on)[0].hideLabel).toBe(true);
    expect('hideLabel' in works(base())[0]).toBe(false);
    const off = base(); off.works[0].hideLabel = false;
    expect('hideLabel' in works(off)[0]).toBe(false);
  });
  it('rejects anything else', () => {
    const m = base(); m.works[0].hideLabel = 'yes';
    expectError(m, 'works[0].hideLabel');
  });
});

describe('defaultMuseum', () => {
  it('is valid and empty', () => {
    const d = defaultMuseum();
    expect(d.version).toBe(4);
    expect(d.areas).toEqual([]);
    expect(d.settings).toEqual({ wallHeight: 3, wallThickness: 0.2, gridSize: 0.5, ceiling: true, wallFinish: { color: '#ffffff', tileSize: 1 }, floorFinish: { color: '#e6e3dd', tileSize: 1 }, ceilingFinish: { color: '#ffffff', tileSize: 1 }, sky: { kind: 'gradient', top: '#8fb8de', horizon: '#eef2f5', bottom: '#d8d4cc' }, spawn: { x: 0, y: 0, yawDeg: 0 } });
    expect(parseMuseum(d).ok).toBe(true);
  });
});

describe('parseMuseum', () => {
  it('accepts the sample museum fixture', () => {
    const r = parseMuseum(sample);
    expect(r.ok ? [] : r.errors).toEqual([]);
  });
  it('accepts a minimal valid museum and ignores unknown fields', () => {
    const m = base();
    m.extra = 1;
    m.walls[0].colour = 'red';
    expect(parseMuseum(m).ok).toBe(true);
  });
  it.each([null, 5, 'x', [], undefined])('rejects non-object root %s', (v) => {
    expect(parseMuseum(v).ok).toBe(false);
  });
  it('rejects wrong version', () => {
    for (const v of [0, 5, '4', undefined]) {
      const m = base(); m.version = v;
      expectError(m, 'version');
    }
  });
  it('rejects missing arrays', () => {
    const m = base(); delete m.walls;
    expectError(m, 'walls: expected an array');
  });
  it('rejects non-finite / non-number values', () => {
    let m = base(); m.settings.wallHeight = NaN;
    expectError(m, 'settings.wallHeight');
    m = base(); m.walls[0].a.x = '1';
    expectError(m, 'walls[0].a.x');
    m = base(); m.walls[0].b.y = Infinity;
    expectError(m, 'walls[0].b.y');
  });
  it.each(['wallHeight', 'wallThickness', 'gridSize'])('rejects non-positive settings.%s', (k) => {
    const m = base(); m.settings[k] = 0;
    expectError(m, `settings.${k}`);
  });
  it('rejects zero-length walls', () => {
    const m = base(); m.walls[0].b = { x: 0, y: 0 };
    expectError(m, 'zero-length');
  });
  it('rejects non-positive work width and bad side', () => {
    let m = base(); m.works[0].width = 0;
    expectError(m, 'works[0].width');
    m = base(); m.works[0].side = 0;
    expectError(m, 'works[0].side');
    m = base(); m.works[0].side = 2;
    expectError(m, 'works[0].side');
  });
  it('rejects dangling wallId with a path', () => {
    const m = base(); m.works[0].wallId = 'w9';
    expectError(m, "works[0].wallId: no wall with id 'w9'");
  });
  it('rejects work media that is missing or not an image', () => {
    let m = base(); m.works[0].mediaId = 'nope';
    expectError(m, 'works[0].mediaId');
    m = base(); m.works[0].mediaId = 'a1';
    expectError(m, 'not an image');
  });
  it('rejects zone media that is missing or not audio', () => {
    let m = base(); m.zones[0].mediaId = 'nope';
    expectError(m, 'zones[0].mediaId');
    m = base(); m.zones[0].mediaId = 'i1';
    expectError(m, 'not audio');
  });
  it('rejects duplicate ids per collection', () => {
    const m = base(); m.walls.push({ id: 'w1', a: { x: 0, y: 1 }, b: { x: 1, y: 1 } });
    expectError(m, "walls[1].id: duplicate id 'w1'");
  });
  it('allows the same id across different collections', () => {
    const m = base(); m.walls[0].id = 'x'; m.works[0].wallId = 'x'; m.works[0].id = 'x';
    expect(parseMuseum(m).ok).toBe(true);
  });
  it('rejects images without dimensions', () => {
    const m = base(); delete m.media[0].width;
    expectError(m, 'media[0].width');
  });
  it.each([
    'media/../x.jpg', '/media/a.jpg', 'a.jpg', 'media/a.gif', 'media/sub/a.jpg', 'media/a b.jpg', 'media/a.JPG', 'media/.jpg', 'http://x/media/a.jpg', 'media/a.jpg\n',
  ])('rejects bad media file path %j', (file) => {
    const m = base(); m.media[0].file = file;
    expectError(m, 'media[0].file');
  });
  it.each(['media/a.jpg', 'media/a-b_C1.jpeg', 'media/a.png', 'media/a.webp', 'media/a.mp3', 'media/a.m4a', 'media/a.aac', 'media/a.ogg', 'media/a.wav'])(
    'accepts media file path %s', (file) => {
      const m = base(); m.media[1].file = file; m.media[0].file = file;
      expect(errorsOf(m)).toEqual([]);
    });
  it('rejects bad zone numbers and shapes', () => {
    let m = base(); m.zones[0].volume = 1.5;
    expectError(m, 'zones[0].volume');
    m = base(); m.zones[0].volume = -0.1;
    expectError(m, 'zones[0].volume');
    m = base(); m.zones[0].fade = -1;
    expectError(m, 'zones[0].fade');
    m = base(); m.zones[0].shape = { kind: 'rect', x: 0, y: 0, w: 0, h: 2 };
    expectError(m, 'zones[0].shape.w');
    m = base(); m.zones[0].shape = { kind: 'circle', cx: 0, cy: 0, r: -1 };
    expectError(m, 'zones[0].shape.r');
    m = base(); m.zones[0].shape = { kind: 'blob' };
    expectError(m, 'zones[0].shape.kind');
  });
  it('accepts fade 0 and volume 0/1', () => {
    const m = base(); m.zones[0].fade = 0; m.zones[0].volume = 1;
    expect(parseMuseum(m).ok).toBe(true);
  });
  it('reports several errors at once', () => {
    const m = base(); m.works[0].wallId = 'w9'; m.zones[0].volume = 3;
    expect(errorsOf(m).length).toBeGreaterThanOrEqual(2);
  });
});

describe('format v2', () => {
  it('accepts textures, wall finishes and media labels', () => {
    const m = base();
    m.settings.wallFinish = { textureId: 't1', color: '#aabbcc', tileSize: 0.5 };
    m.walls[0].finish = { color: '#FF00ff', tileSize: 2 };
    const r = parseMuseum(m);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.museum.version).toBe(4);
      expect(r.museum.settings.wallFinish.textureId).toBe('t1');
      expect(r.museum.media[0].title).toBe('a');
      expect(r.museum.walls[0].finish).toEqual({ color: '#FF00ff', tileSize: 2 });
    }
  });
  it('requires settings.wallFinish', () => {
    const m = base(); delete m.settings.wallFinish;
    expectError(m, 'settings.wallFinish');
  });
  it('rejects unknown media kinds', () => {
    const m = base(); m.media[0].kind = 'video';
    expectError(m, 'media[0].kind');
  });
  it('requires dimensions for textures', () => {
    const m = base(); delete m.media[1].height;
    expectError(m, 'media[1].height');
  });
  it('rejects non-string labels', () => {
    for (const k of ['title', 'artist', 'description']) {
      const m = base(); m.media[0][k] = 5;
      expectError(m, `media[0].${k}`);
    }
  });
  it.each(['red', '#fff', '#12345g', '#1234567', 5, undefined])('rejects bad finish colour %j', (c) => {
    const m = base(); m.walls[0].finish = { color: c, tileSize: 1 };
    expectError(m, 'walls[0].finish.color');
  });
  it.each([0, -1, NaN, Infinity, '1'])('rejects bad tileSize %j', (t) => {
    const m = base(); m.settings.wallFinish.tileSize = t;
    expectError(m, 'settings.wallFinish.tileSize');
  });
  it('rejects a textureId that is missing or not a texture (settings and wall)', () => {
    let m = base(); m.settings.wallFinish.textureId = 'nope';
    expectError(m, "settings.wallFinish.textureId: no media with id 'nope'");
    m = base(); m.walls[0].finish = { textureId: 'i1', color: '#ffffff', tileSize: 1 };
    expectError(m, 'walls[0].finish.textureId: media');
    m = base(); m.walls[0].finish = { textureId: 3, color: '#ffffff', tileSize: 1 };
    expectError(m, 'walls[0].finish.textureId');
  });
  it('rejects hanging a texture', () => {
    const m = base(); m.works[0].mediaId = 't1';
    expectError(m, 'not an image');
  });
  it('drops label fields on works', () => {
    const m = base(); m.works[0].title = 'old';
    const r = parseMuseum(m);
    expect(r.ok && 'title' in r.museum.works[0]).toBe(false);
  });
});

describe('v1 migration', () => {
  const v1 = (): Any => {
    const m = base();
    m.version = 1;
    delete m.settings.wallFinish;
    m.media = m.media.filter((x: Any) => x.kind !== 'texture').map((x: Any) => ({ id: x.id, kind: x.kind, file: x.file, name: x.name, width: x.width, height: x.height }));
    m.works = [{ id: 'k1', mediaId: 'i1', wallId: 'w1', side: 1, t: 1, centerHeight: 1.5, width: 1, title: 'First', artist: 'A' }];
    return m;
  };
  it('moves labels to media, adds default finish, sets version 4 (v1 -> v4)', () => {
    const m = v1();
    m.works[0].description = 'desc';
    const r = parseMuseum(m);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.museum.version).toBe(4);
    expect(r.museum.settings.wallFinish).toEqual({ color: '#ffffff', tileSize: 1 });
    expect(r.museum.settings.floorFinish).toEqual({ color: '#e6e3dd', tileSize: 1 });
    expect(r.museum.settings.ceilingFinish).toEqual({ color: '#ffffff', tileSize: 1 });
    expect(r.museum.settings.sky).toEqual({ kind: 'gradient', top: '#8fb8de', horizon: '#eef2f5', bottom: '#d8d4cc' });
    expect(r.museum.areas).toEqual([]);
    const img = r.museum.media.find((x) => x.id === 'i1')!;
    expect(img).toMatchObject({ title: 'First', artist: 'A', description: 'desc' });
    expect(r.museum.works[0]).not.toHaveProperty('title');
    expect(r.museum.works[0]).not.toHaveProperty('artist');
    expect(r.museum.works[0]).not.toHaveProperty('description');
  });
  it('first work wins when two works share a media item', () => {
    const m = v1();
    m.works.push({ id: 'k2', mediaId: 'i1', wallId: 'w1', side: -1, t: 2, centerHeight: 1.5, width: 1, title: 'Second', artist: 'B' });
    const r = parseMuseum(m);
    expect(r.ok && r.museum.media[0].title).toBe('First');
    expect(r.ok && r.museum.media[0].artist).toBe('A');
  });
  it('an empty value does not override a later non-empty one', () => {
    const m = v1();
    m.works[0].title = '';
    m.works.push({ id: 'k2', mediaId: 'i1', wallId: 'w1', side: -1, t: 2, centerHeight: 1.5, width: 1, title: 'Later', artist: '' });
    const r = parseMuseum(m);
    expect(r.ok && r.museum.media[0].title).toBe('Later');
    expect(r.ok && r.museum.media[0].artist).toBe('A');
  });
  it('omits label fields that are empty everywhere', () => {
    const m = v1();
    m.works[0].title = ''; m.works[0].artist = '';
    const r = parseMuseum(m);
    expect(r.ok && r.museum.media[0]).not.toHaveProperty('title');
  });
  it('keeps v1 files that were invalid under v1 rules invalid', () => {
    let m = v1(); delete m.works[0].artist;
    expectError(m, 'works[0].artist');
    m = v1(); m.works[0].wallId = 'nope';
    expectError(m, 'works[0].wallId');
    m = v1(); m.media[0].kind = 'texture';
    expectError(m, 'media[0].kind');
  });
  it('migrates a copy of the sample museum fixture', () => {
    const copy = JSON.parse(JSON.stringify(sample));
    const r = parseMuseum(copy);
    expect(r.ok ? [] : r.errors).toEqual([]);
    expect(r.ok && r.museum.version).toBe(4);
    expect(JSON.stringify(copy)).toBe(JSON.stringify(sample)); // input not mutated
  });
});

describe('format v3', () => {
  const area = (): Any => ({ id: 'a1', name: 'Rug', rect: { x: 0, y: 0, w: 2, h: 3 }, floor: { textureId: 't1', color: '#ffffff', tileSize: 0.5 }, ceiling: { color: '#aabbcc', tileSize: 1 } });
  it('accepts floor/ceiling finishes and areas', () => {
    const m = base();
    m.settings.floorFinish = { textureId: 't1', color: '#112233', tileSize: 2 };
    m.areas = [area(), { id: 'a2', name: '', rect: { x: -1, y: -1, w: 1, h: 1 }, ceiling: { color: '#000000', tileSize: 1 } }];
    const r = parseMuseum(m);
    expect(r.ok ? [] : r.errors).toEqual([]);
    if (r.ok) {
      expect(r.museum.areas.map((a) => a.id)).toEqual(['a1', 'a2']);
      expect(r.museum.areas[1].floor).toBeUndefined();
      expect(r.museum.settings.floorFinish.textureId).toBe('t1');
    }
  });
  it('requires the settings finishes and the areas array', () => {
    let m = base(); delete m.settings.floorFinish;
    expectError(m, 'settings.floorFinish');
    m = base(); delete m.settings.ceilingFinish;
    expectError(m, 'settings.ceilingFinish');
    m = base(); delete m.areas;
    expectError(m, 'areas: expected an array');
  });
  it('validates settings floor/ceiling finishes like wall finishes', () => {
    let m = base(); m.settings.floorFinish.color = 'red';
    expectError(m, 'settings.floorFinish.color');
    m = base(); m.settings.ceilingFinish.tileSize = 0;
    expectError(m, 'settings.ceilingFinish.tileSize');
    m = base(); m.settings.floorFinish.textureId = 'i1';
    expectError(m, 'settings.floorFinish.textureId: media');
    m = base(); m.settings.ceilingFinish.textureId = 'nope';
    expectError(m, "settings.ceilingFinish.textureId: no media with id 'nope'");
  });
  it('rejects duplicate area ids, bad rects, missing finishes and bad area textures', () => {
    let m = base(); m.areas = [area(), area()];
    expectError(m, "areas[1].id: duplicate id 'a1'");
    m = base(); m.areas = [area()]; m.areas[0].rect.w = 0;
    expectError(m, 'areas[0].rect.w');
    m = base(); m.areas = [area()]; m.areas[0].rect.h = -1;
    expectError(m, 'areas[0].rect.h');
    m = base(); m.areas = [area()]; m.areas[0].rect.x = NaN;
    expectError(m, 'areas[0].rect.x');
    m = base(); m.areas = [area()]; delete m.areas[0].rect;
    expectError(m, 'areas[0].rect');
    m = base(); m.areas = [area()]; delete m.areas[0].floor; delete m.areas[0].ceiling;
    expectError(m, 'areas[0]: needs');
    m = base(); m.areas = [area()]; m.areas[0].floor.tileSize = 0;
    expectError(m, 'areas[0].floor.tileSize');
    m = base(); m.areas = [area()]; m.areas[0].ceiling.color = 'x';
    expectError(m, 'areas[0].ceiling.color');
    m = base(); m.areas = [area()]; m.areas[0].floor.textureId = 'nope';
    expectError(m, "areas[0].floor.textureId: no media with id 'nope'");
    m = base(); m.areas = [area()]; m.areas[0].ceiling.textureId = 'a1';
    expectError(m, 'areas[0].ceiling.textureId: media');
    m = base(); m.areas = [area()]; m.areas[0].name = 5;
    expectError(m, 'areas[0].name');
  });
  it('migrates v2 to v4 with default finishes and no areas', () => {
    const m = base();
    m.version = 2;
    delete m.settings.floorFinish; delete m.settings.ceilingFinish; delete m.areas;
    const r = parseMuseum(m);
    expect(r.ok ? [] : r.errors).toEqual([]);
    if (!r.ok) return;
    expect(r.museum.version).toBe(4);
    expect(r.museum.settings.floorFinish).toEqual({ color: '#e6e3dd', tileSize: 1 });
    expect(r.museum.settings.ceilingFinish).toEqual({ color: '#ffffff', tileSize: 1 });
    expect(r.museum.areas).toEqual([]);
  });
});

describe('format v4', () => {
  const pano = { id: 'p1', kind: 'panorama', file: 'media/p.jpg', name: 'p.jpg', width: 4096, height: 2048 };
  const withPano = (): Any => { const m = base(); m.media.push({ ...pano }); return m; };
  it('accepts a gradient and a panorama sky', () => {
    let r = parseMuseum(base());
    expect(r.ok && r.museum.settings.sky).toEqual({ kind: 'gradient', top: '#8fb8de', horizon: '#eef2f5', bottom: '#d8d4cc' });
    const m = withPano(); m.settings.sky = { kind: 'panorama', textureId: 'p1', rotationDeg: -45 };
    r = parseMuseum(m);
    expect(r.ok ? [] : r.errors).toEqual([]);
    expect(r.ok && r.museum.settings.sky).toEqual({ kind: 'panorama', textureId: 'p1', rotationDeg: -45 });
  });
  it('rejects bad skies', () => {
    let m = base(); delete m.settings.sky;
    expectError(m, 'settings.sky');
    m = base(); m.settings.sky.kind = 'cube';
    expectError(m, 'settings.sky.kind');
    m = base(); m.settings.sky.top = 'blue';
    expectError(m, 'settings.sky.top');
    m = base(); delete m.settings.sky.bottom;
    expectError(m, 'settings.sky.bottom');
    m = withPano(); m.settings.sky = { kind: 'panorama', textureId: 'nope', rotationDeg: 0 };
    expectError(m, "settings.sky.textureId: no media with id 'nope'");
    m = withPano(); m.settings.sky = { kind: 'panorama', textureId: 't1', rotationDeg: 0 };
    expectError(m, 'settings.sky.textureId: media');
    m = withPano(); m.settings.sky = { kind: 'panorama', textureId: 'p1', rotationDeg: Infinity };
    expectError(m, 'settings.sky.rotationDeg');
    m = withPano(); m.settings.sky = { kind: 'panorama', textureId: 'p1' };
    expectError(m, 'settings.sky.rotationDeg');
  });
  it('panorama media needs width/height; hanging or texturing it is rejected', () => {
    let m = withPano(); delete m.media[3].width;
    expectError(m, 'media[3].width');
    m = withPano(); m.works[0].mediaId = 'p1';
    expectError(m, 'not an image');
    m = withPano(); m.settings.floorFinish.textureId = 'p1';
    expectError(m, 'settings.floorFinish.textureId: media');
  });
  it('v3 files do not know panoramas', () => {
    const m = withPano(); m.version = 3; delete m.settings.sky;
    expectError(m, 'media[3].kind');
  });
  it('areas: roomHeight is a positive number and can stand alone', () => {
    const h = (v: unknown): Any => ({ id: 'h', name: 'Hall', rect: { x: 0, y: 0, w: 2, h: 2 }, roomHeight: v });
    let m = base(); m.areas = [h(5)];
    const r = parseMuseum(m);
    expect(r.ok ? [] : r.errors).toEqual([]);
    expect(r.ok && r.museum.areas[0].roomHeight).toBe(5);
    expect(r.ok && JSON.parse(JSON.stringify(r.museum.areas[0]))).toEqual(h(5));
    for (const bad of [0, -1, '5', null, NaN]) {
      m = base(); m.areas = [h(bad)];
      expectError(m, 'areas[0].roomHeight');
    }
    m = base(); m.areas = [{ ...h(4), floor: { color: '#112233', tileSize: 1 } }];
    expect(errorsOf(m)).toEqual([]);
    m = base(); m.areas = [{ id: 'x', name: '', rect: { x: 0, y: 0, w: 1, h: 1 } }];
    expectError(m, 'roomHeight');
  });
  it('areas: openSky alone is enough, must be true, excludes ceiling', () => {
    const o = (): Any => ({ id: 'o', name: 'Yard', rect: { x: 0, y: 0, w: 2, h: 2 }, openSky: true });
    let m = base(); m.areas = [o()];
    let r = parseMuseum(m);
    expect(r.ok ? [] : r.errors).toEqual([]);
    expect(r.ok && r.museum.areas[0].openSky).toBe(true);
    m = base(); m.areas = [{ ...o(), floor: { color: '#112233', tileSize: 1 } }];
    expect(errorsOf(m)).toEqual([]);
    m = base(); m.areas = [{ ...o(), openSky: false }];
    expectError(m, 'areas[0].openSky');
    m = base(); m.areas = [{ ...o(), openSky: 1 }];
    expectError(m, 'areas[0].openSky');
    m = base(); m.areas = [{ ...o(), ceiling: { color: '#000000', tileSize: 1 } }];
    expectError(m, 'mutually exclusive');
    m = base(); m.areas = [{ id: 'x', name: '', rect: { x: 0, y: 0, w: 1, h: 1 } }];
    expectError(m, 'areas[0]: needs');
  });
  it('migrates v3 to v4 with the default sky', () => {
    const m = base(); m.version = 3; delete m.settings.sky;
    const r = parseMuseum(m);
    expect(r.ok ? [] : r.errors).toEqual([]);
    expect(r.ok && r.museum.version).toBe(4);
    expect(r.ok && r.museum.settings.sky.kind).toBe('gradient');
  });
});

describe('wall gradient (colorTop)', () => {
  it('round-trips on the default and per-wall wall finish', () => {
    const m = base();
    m.settings.wallFinish = { color: '#112233', colorTop: '#AABBCC', tileSize: 1 };
    m.walls[0].finish = { color: '#000000', colorTop: '#ffffff', tileSize: 2 };
    const r = parseMuseum(m);
    expect(r.ok ? [] : r.errors).toEqual([]);
    if (!r.ok) return;
    expect(r.museum.version).toBe(4);
    expect(r.museum.settings.wallFinish.colorTop).toBe('#AABBCC');
    expect(r.museum.walls[0].finish).toEqual({ color: '#000000', colorTop: '#ffffff', tileSize: 2 });
    const again = parseMuseum(JSON.parse(JSON.stringify(r.museum)));
    expect(again.ok && again.museum).toEqual(r.museum);
  });
  it.each(['red', '#fff', '#12345g', 5, null])('rejects bad colorTop %j', (c) => {
    let m = base(); m.settings.wallFinish.colorTop = c;
    expectError(m, 'settings.wallFinish.colorTop');
    m = base(); m.walls[0].finish = { color: '#ffffff', colorTop: c, tileSize: 1 };
    expectError(m, 'walls[0].finish.colorTop');
  });
  it('rejects colorTop on floor, ceiling and area finishes', () => {
    let m = base(); m.settings.floorFinish.colorTop = '#ffffff';
    expectError(m, 'settings.floorFinish.colorTop');
    m = base(); m.settings.ceilingFinish.colorTop = '#ffffff';
    expectError(m, 'settings.ceilingFinish.colorTop');
    m = base(); m.areas = [{ id: 'a1', name: '', rect: { x: 0, y: 0, w: 1, h: 1 }, floor: { color: '#ffffff', colorTop: '#000000', tileSize: 1 } }];
    expectError(m, 'areas[0].floor.colorTop');
    m = base(); m.areas = [{ id: 'a1', name: '', rect: { x: 0, y: 0, w: 1, h: 1 }, ceiling: { color: '#ffffff', colorTop: '#000000', tileSize: 1 } }];
    expectError(m, 'areas[0].ceiling.colorTop');
  });
});

describe('wall.windows', () => {
  const win = (o: Any = {}): Any => ({ id: 'a', t: 2, width: 1.2, sill: 0.9, height: 1.4, ...o });
  const withWindows = (list: unknown): Any => {
    const m = base();
    m.walls[0].windows = list;
    return m;
  };
  const parsed = (m: Any) => {
    const r = parseMuseum(m);
    if (!r.ok) throw new Error(r.errors.join());
    return r.museum;
  };
  it('accepts a wall without windows and leaves the field out', () => {
    expect('windows' in parsed(base()).walls[0]).toBe(false);
  });
  it('accepts valid windows, glass included, and keeps them', () => {
    const m = parsed(withWindows([win(), win({ id: 'b', t: 3.5, sill: 0, glass: true })]));
    expect(m.walls[0].windows).toEqual([win(), win({ id: 'b', t: 3.5, sill: 0, glass: true })]);
  });
  it('accepts overlapping, past-the-end and above-the-top windows: the check reports them', () => {
    const m = parsed(withWindows([win({ t: 2 }), win({ id: 'b', t: 2.5 }), win({ id: 'c', t: 3.9, width: 3 }), win({ id: 'd', t: 1, sill: 2.5, height: 4 })]));
    expect(m.walls[0].windows).toHaveLength(4);
  });
  it('drops an empty windows list', () => {
    expect('windows' in parsed(withWindows([])).walls[0]).toBe(false);
  });
  it('a museum without windows round-trips with no windows key', () => {
    const m = parsed(JSON.parse(JSON.stringify(sample)));
    const text = JSON.stringify(m);
    expect(text.includes('windows')).toBe(false);
    expect(JSON.stringify(parsed(JSON.parse(text)))).toBe(text);
  });
  it('rejects a windows field that is not an array', () => {
    expectError(withWindows({}), 'walls[0].windows: expected an array');
    expectError(withWindows('x'), 'walls[0].windows: expected an array');
  });
  it('rejects a bad id, a duplicate id and a non-object entry', () => {
    expectError(withWindows([win({ id: '' })]), 'windows[0].id: must not be empty');
    expectError(withWindows([win({ id: 5 })]), 'windows[0].id: expected a string');
    expectError(withWindows([win(), win({ t: 3 })]), "windows[1].id: duplicate id 'a'");
    expectError(withWindows([7]), 'windows[0]: expected an object');
  });
  it('rejects non-finite numbers', () => {
    for (const k of ['t', 'width', 'sill', 'height']) {
      expectError(withWindows([win({ [k]: 'x' })]), `windows[0].${k}: expected a finite number`);
      expectError(withWindows([win({ [k]: null })]), `windows[0].${k}`);
    }
    const nan = withWindows([win()]);
    nan.walls[0].windows[0].t = Number.POSITIVE_INFINITY;
    expect(errorsOf(JSON.parse(JSON.stringify(nan))).length).toBeGreaterThan(0); // JSON turns Infinity into null
  });
  it('rejects width <= 0, height <= 0 and sill < 0 (sill 0 is fine)', () => {
    expectError(withWindows([win({ width: 0 })]), 'windows[0].width: must be > 0');
    expectError(withWindows([win({ height: -1 })]), 'windows[0].height: must be > 0');
    expectError(withWindows([win({ sill: -0.1 })]), 'windows[0].sill: must be >= 0');
    expect(errorsOf(withWindows([win({ sill: 0 })]))).toEqual([]);
  });
  it('rejects glass that is not true', () => {
    expectError(withWindows([win({ glass: false })]), 'windows[0].glass: must be true when present');
    expectError(withWindows([win({ glass: 'yes' })]), 'windows[0].glass');
  });
});
