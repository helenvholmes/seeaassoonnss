"use client";

import { MarkdownTextarea } from "./MarkdownTextarea";
import { curlTyped } from "@/lib/smart-quotes";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { DEFAULT_SCATTER, MAP_ZOOM_MAX, MAP_ZOOM_MIN, MAX_CANVAS_HEIGHT, MAX_CROP_ZOOM, MAX_SKETCH_CODE, QUOTE_EFFECTS, QUOTE_FONTS, ROUTE_MAX_STOPS, SHAPES, slugProblem, type ShapeKind, type Crop, type ModelContent, type PhotoItem, type QuoteEffect, type RouteItem, type Item, type Layout, type Placement, type Scatter, type SeasonDoc } from "@/lib/schema";
import { ModelPanel, PlaceSearch } from "./Tools";
import { ColorPicker, docColors } from "./ColorPicker";
import { formatBytes } from "./upload";
import { imageUrl, quoteSize } from "../ItemContent";
import { formatDuration } from "../items/VoiceNoteView";
import type { LayerMove } from "./ops";
import { alignAllToRoute, alignToRouteStop, normalizeRotation, placementOf, setRouteStops } from "./ops";
import { parseRouteGeoJSON } from "@/lib/route";
import { isCropped, NO_CROP, zoomCrop } from "@/lib/crop";
import { nextPartNumber, seriesKey, sortParts, type SeriesOption } from "@/lib/series";

interface Props {
  id: string;
  doc: SeasonDoc;
  item: Item | null;
  slug: string;
  onSlugChange: (slug: string) => void;
  /** Whether the slug still follows the title (a draft whose slug was never set by hand). */
  slugAuto: boolean;
  change: (next: SeasonDoc | ((d: SeasonDoc) => SeasonDoc), key?: string | null) => void;
  updateItem: (fn: (item: Item) => Item, key?: string) => void;
  layer: (move: LayerMove) => void;
  duplicate: () => void;
  remove: () => void;
  mediaBase: string;
  layout: Layout;
  /** Whether the selected photo is in crop mode. */
  cropping: boolean;
  setCropping: (on: boolean) => void;
  sortOrder: number | null;
  onSortOrderChange: (n: number | null) => void;
  /** The series in the owner's seasons (this one included, as it was when the editor opened). */
  seriesOptions: SeriesOption[];
  select: (id: string | null) => void;
  setMobileVisible: (id: string, visible: boolean) => void;
  resetMobile: (kind: "scaled" | "column") => void;
  /** Turns the automatic mobile layout on (rebuilding mobile now) or off. */
  setMobileAuto: (on: boolean) => void;
  addBackgroundModel: (file: File, textureSize: 1024 | 2048) => void;
  /** Changes a model on an item (its id) or on the background ("background"). A string `undoable` merges steps with the same key. */
  setModelContent: (target: string, patch: Partial<ModelContent>, undoable: boolean | string) => void;
  redrawPoster: (target: string, content: ModelContent) => void;
  scatter: (s: Scatter) => void;
  sketchError: string | null;
  clearSketchError: () => void;
}

function itemLabel(item: Item): string {
  const cut = (t: string) => t.replace(/[*_\[\]()#>`]/g, "").slice(0, 30);
  switch (item.type) {
    case "photo":
      return item.content.alt ? `photo: ${cut(item.content.alt)}` : "photo";
    case "video":
      return item.content.alt ? `video: ${cut(item.content.alt)}` : "video";
    case "sticker":
      return item.content.alt ? `sticker: ${cut(item.content.alt)}` : "sticker";
    case "playlist":
      return `${item.content.kind === "track" ? "song" : "playlist"}: ${cut(item.content.title)}`;
    case "map":
      return `map: ${cut(item.content.label || `${item.content.lat}, ${item.content.lon}`)}`;
    case "voice_note":
      return item.content.caption ? `voice note: ${cut(item.content.caption)}` : "voice note";
    case "quote":
      return item.content.binding ?? `quote: ${cut(item.content.markdown)}`;
    case "route":
      return `route map: ${item.content.stops.length} stops`;
    case "model_3d":
      return item.content.alt ? `3D model: ${cut(item.content.alt)}` : "3D model";
    case "shape":
      return `shape: ${item.content.shape}`;
  }
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

/** A number input that only commits finite values. Shows `digits` decimals. */
function NumberInput({ value, onChange, step = 1, min, digits }: { value: number; onChange: (n: number) => void; step?: number; min?: number; digits?: number }) {
  const places = digits ?? (step < 0.1 ? 4 : 1);
  const show = (n: number) => String(Math.round(n * 10 ** places) / 10 ** places);
  const [text, setText] = useState(show(value));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setText(show(value)), [value]);
  return (
    <input
      type="number"
      step={step}
      min={min}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== "" && Number.isFinite(n) && (min === undefined || n >= min)) onChange(n);
      }}
    />
  );
}

const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** Month and year as two plain controls (the native month picker is missing in some browsers). */
function MonthInput({ value, onChange }: { value: string | null; onChange: (month: string | null) => void }) {
  const [year, month] = value ? value.split("-") : ["", ""];
  const [yearText, setYearText] = useState(year);
  useEffect(() => setYearText(year), [year]);
  const emit = (y: string, m: string) => {
    if (!m) return onChange(null);
    const yy = /^\d{4}$/.test(y) ? y : String(new Date().getFullYear());
    onChange(`${yy}-${m}`);
  };
  return (
    <div className="row" style={{ flexWrap: "nowrap" }}>
      <select value={month} onChange={(e) => emit(yearText, e.target.value)} aria-label="Month">
        <option value="">no month</option>
        {MONTH_NAMES.map((name, i) => (
          <option key={name} value={String(i + 1).padStart(2, "0")}>
            {name}
          </option>
        ))}
      </select>
      <input
        type="number"
        aria-label="Year"
        placeholder="year"
        min={1900}
        max={2999}
        value={yearText}
        disabled={!month}
        onChange={(e) => {
          setYearText(e.target.value);
          if (/^\d{4}$/.test(e.target.value)) emit(e.target.value, month);
        }}
        style={{ width: 90 }}
      />
    </div>
  );
}

/** Which series this season is a part of, and which part. Seasons with the same series name link to each other. */
function SeriesField({ id, doc, change, seriesOptions }: Props) {
  const series = doc.series ?? null;
  const [name, setName] = useState(series?.name ?? "");
  useEffect(() => setName(doc.series?.name ?? ""), [doc.series?.name]);
  const key = seriesKey(name);
  const others = (seriesOptions.find((o) => seriesKey(o.name) === key)?.members ?? []).filter((m) => m.id !== id);
  // Typing the name is one undo step, changing the part another.
  const setSeries = (next: SeasonDoc["series"], key = "season:series") => change((d) => ({ ...d, series: next }), key);
  const clash = series ? others.find((m) => m.part === series.part) : undefined;
  const listId = `series-names-${id}`;
  return (
    <Field label="Series">
      <input
        type="text"
        list={listId}
        placeholder="none"
        maxLength={100}
        value={name}
        onChange={(e) => {
          const text = e.target.value;
          setName(text);
          const k = seriesKey(text);
          if (!k) return setSeries(null);
          const members = (seriesOptions.find((o) => seriesKey(o.name) === k)?.members ?? []).filter((m) => m.id !== id);
          // Keep the part number while the name is typed; a season joining a series goes after its last part.
          const sameSeries = series && seriesKey(series.name) === k;
          const part = sameSeries || (series && members.length === 0) ? series!.part : nextPartNumber(members.map((m) => m.part));
          setSeries({ name: text.trim().replace(/\s+/g, " "), part });
        }}
      />
      <datalist id={listId}>
        {seriesOptions.map((o) => (
          <option key={seriesKey(o.name)} value={o.name} />
        ))}
      </datalist>
      {series ? (
        <>
          <div className="row" style={{ flexWrap: "nowrap", alignItems: "center" }}>
            <span className="small">part</span>
            <NumberInput value={series.part} min={1} onChange={(n) => setSeries({ ...series, part: Math.min(999, Math.max(1, Math.round(n))) }, "season:series-part")} />
          </div>
          {others.length ? (
            <ul className="series-members small muted">
              {sortParts([...others.map((m) => ({ ...m, slug: m.id, self: false })), { id, slug: id, title: doc.title, part: series.part, status: "draft" as const, self: true }]).map((m) => (
                <li key={m.id}>
                  {m.part}. {m.title || "untitled"}
                  {m.self ? " (this season)" : m.status === "draft" ? " (draft)" : ""}
                </li>
              ))}
            </ul>
          ) : null}
          {clash ? <span className="small error">“{clash.title || "untitled"}” is also part {series.part}.</span> : null}
          <span className="small muted">
            {others.length ? "Readers get a menu of the parts and a link to the next one, once each part is published." : "A new series. Give other seasons the same series name to link them."}
          </span>
        </>
      ) : (
        <span className="small muted">Seasons with the same series name link to each other, in order of their part number.</span>
      )}
    </Field>
  );
}

function SortOrderField({ id, sortOrder, onSortOrderChange }: Pick<Props, "id" | "sortOrder" | "onSortOrderChange">) {
  const [text, setText] = useState(sortOrder === null ? "" : String(sortOrder));
  const [message, setMessage] = useState<string | null>(null);
  const parsed = text.trim() === "" ? null : Number(text);
  const valid = parsed === null || (Number.isInteger(parsed) && parsed >= 1 && parsed <= 9999);
  return (
    <Field label="Pin on the index page at position">
      <div className="row" style={{ flexWrap: "nowrap" }}>
        <input type="number" min={1} step={1} placeholder="by date" value={text} onChange={(e) => setText(e.target.value)} />
        <button
          disabled={!valid || parsed === sortOrder}
          onClick={async () => {
            try {
              await api(`/seasons/${id}`, { method: "PATCH", body: { sortOrder: parsed } });
              onSortOrderChange(parsed);
              setMessage(parsed === null ? "Listed by date." : `Pinned at position ${parsed}.`);
            } catch (e) {
              setMessage((e as Error).message);
            }
          }}
        >
          Save
        </button>
      </div>
      <span className="small muted">{message ?? "Pinned seasons come first; the rest are newest first."}</span>
    </Field>
  );
}

function MobileSettings({ doc, resetMobile, setMobileVisible, select, setMobileAuto }: Props) {
  const hidden = doc.items.filter((i) => !i.mobile);
  return (
    <div className="stack">
      <p className="tools-heading">mobile layout</p>
      <p className="small muted">Content is shared with desktop. Positions, sizes, layers and text sizes here are for screens narrower than 960 px.</p>
      <label className="row small">
        <input
          type="checkbox"
          checked={doc.mobileAuto !== false}
          onChange={(e) => {
            if (e.target.checked && !confirm("Replace the mobile layout with one built from desktop? It then follows every desktop change until you move something on mobile.")) return;
            setMobileAuto(e.target.checked);
          }}
        />
        Build automatically from desktop
      </label>
      <span className="small muted">
        {doc.mobileAuto !== false
          ? "Mobile follows desktop: side-by-side items stack in reading order, small items pair up, stickers stay on what they sit on. Moving anything here turns this off; undo turns it back on."
          : "You arrange mobile yourself. Turn this on to have it built from desktop again."}
      </span>
      <div className="row">
        <button onClick={() => resetMobile("scaled")}>Reset: scaled desktop</button>
        <button onClick={() => resetMobile("column")}>Reset: single column</button>
      </div>
      {hidden.length ? (
        <div className="stack" style={{ gap: 4 }}>
          <span className="small muted">Hidden on mobile</span>
          {hidden.map((i) => (
            <div key={i.id} className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
              <span className="small">{itemLabel(i)}</span>
              <button
                onClick={() => {
                  setMobileVisible(i.id, true);
                  select(i.id);
                }}
              >
                Show
              </button>
            </div>
          ))}
        </div>
      ) : null}
      <hr />
    </div>
  );
}

/** Picks the photo shown for this season on the index page and in link previews. */
function CoverField({ doc, change, mediaBase }: Props) {
  const photos = doc.items.filter((i): i is PhotoItem => i.type === "photo");
  const chosen = photos.find((p) => p.id === doc.coverItemId) ?? null;
  const shown = chosen ?? photos[0] ?? null;
  return (
    <Field label="Cover image">
      {photos.length ? (
        <>
          <div className="cover-picker" role="radiogroup" aria-label="Cover image">
            {photos.map((p) => (
              <button
                key={p.id}
                role="radio"
                aria-checked={p.id === shown?.id}
                aria-label={p.content.alt || "photo"}
                className={p.id === shown?.id ? "cover-choice is-chosen" : "cover-choice"}
                onClick={() => change((d) => ({ ...d, coverItemId: p.id }), "season:cover")}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={imageUrl(mediaBase, p.content.mediaId, p.content.widths[0])} alt="" loading="lazy" draggable={false} />
              </button>
            ))}
          </div>
          <span className="small muted">
            {chosen ? "Shown on the seasons index and in link previews. " : "None chosen, so the first photo is used. "}
            {chosen ? (
              <button className="quiet" style={{ padding: 0, textDecoration: "underline" }} onClick={() => change((d) => ({ ...d, coverItemId: null }), "season:cover")}>
                Use the first photo instead
              </button>
            ) : null}
          </span>
        </>
      ) : (
        <span className="small muted">Add a photo to choose a cover. It is shown on the seasons index and in link previews.</span>
      )}
    </Field>
  );
}

function SeasonSettings(props: Props) {
  const { id, doc, slug, onSlugChange, change, layout, slugAuto } = props;
  const router = useRouter();
  const [slugDraft, setSlugDraft] = useState(slug);
  const [slugMessage, setSlugMessage] = useState<string | null>(null);
  const set = <K extends keyof SeasonDoc>(key: K, value: SeasonDoc[K]) => change((d) => ({ ...d, [key]: value }), `season:${key}`);
  const problem = slugDraft === slug ? null : slugProblem(slugDraft);
  // Keep the field in step when the slug follows the title.
  useEffect(() => setSlugDraft(slug), [slug]);

  return (
    <div className="stack">
      {layout === "mobile" ? <MobileSettings {...props} /> : null}
      <p className="tools-heading">season</p>
      <Field label="Title">
        <input type="text" value={doc.title} onChange={(e) => set("title", curlTyped(e.target, e.nativeEvent, doc.title))} />
      </Field>
      <Field label="Subtitle (Markdown: **bold** ⌘B, _italic_ ⌘I)">
        <MarkdownTextarea rows={3} value={doc.subtitle} onChange={(v) => set("subtitle", v)} />
      </Field>
      <Field label="Period">
        <input type="text" placeholder="fall 2026" value={doc.period} onChange={(e) => set("period", e.target.value)} />
      </Field>
      <Field label="Slug">
        <div className="row" style={{ flexWrap: "nowrap" }}>
          <input type="text" value={slugDraft} onChange={(e) => setSlugDraft(e.target.value.toLowerCase())} />
          <button
            disabled={slugDraft === slug || !!problem}
            onClick={async () => {
              try {
                await api(`/seasons/${id}`, { method: "PATCH", body: { slug: slugDraft } });
                onSlugChange(slugDraft);
                setSlugMessage("Slug changed. The old address no longer works.");
              } catch (e) {
                setSlugMessage((e as Error).message);
              }
            }}
          >
            Save
          </button>
        </div>
        {problem ? (
          <span className="small error">{problem}</span>
        ) : slugMessage ? (
          <span className="small muted">{slugMessage}</span>
        ) : slugAuto ? (
          <span className="small muted">Follows the title until you publish or set a slug here.</span>
        ) : null}
      </Field>
      <SeriesField {...props} />
      <SortOrderField id={id} sortOrder={props.sortOrder} onSortOrderChange={props.onSortOrderChange} />
      <Field label="Month">
        <MonthInput value={doc.month ?? null} onChange={(m) => change((d) => ({ ...d, month: m }), "season:month")} />
        <span className="small muted">Orders the index page (newest first). Shown when the period is empty.</span>
      </Field>
      <CoverField {...props} />
      <Field label={`Minimum page length (${layout}, ${layout === "desktop" ? 1440 : 390} wide)`}>
        <NumberInput
          value={layout === "desktop" ? doc.desktopHeight : doc.mobileHeight}
          min={200}
          step={layout === "desktop" ? 50 : 20}
          onChange={(n) => set(layout === "desktop" ? "desktopHeight" : "mobileHeight", Math.min(MAX_CANVAS_HEIGHT, n))}
        />
        <span className="small muted">The page grows to fit everything on it, with no limit. This only adds empty space at the end.</span>
      </Field>
      <Field label="Background">
        <div className="row">
          <ColorPicker label="Background" value={doc.background.value} swatches={docColors(doc)} onChange={(value) => set("background", { type: "color", value })} />
        </div>
      </Field>
      <BackgroundLayerSettings {...props} />
      <hr />
      <ScatterSettings {...props} />
      <hr />
      <button
        className="quiet error"
        style={{ alignSelf: "flex-start" }}
        onClick={async () => {
          if (!confirm(`Delete "${doc.title || "untitled"}"? This cannot be undone.`)) return;
          await api(`/seasons/${id}`, { method: "DELETE" });
          router.push("/edit");
        }}
      >
        Delete season
      </button>
    </div>
  );
}

function BackgroundLayerSettings(props: Props) {
  const { doc, change } = props;
  const layer = doc.backgroundLayer;
  // "A 3D model" chosen, waiting for its upload.
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (layer?.kind === "model") setPending(false);
  }, [layer?.kind]);
  const shown = pending ? "model" : (layer?.kind ?? "none");
  return (
    <div className="stack">
      <Field label="Behind all items">
        <select
          value={shown}
          onChange={(e) => {
            const next = e.target.value;
            props.clearSketchError();
            setPending(next === "model" && layer?.kind !== "model");
            if (next === "none") change((d) => ({ ...d, backgroundLayer: null }));
            if (next === "sketch" && layer?.kind !== "sketch") change((d) => ({ ...d, backgroundLayer: { kind: "sketch", sketchId: null, name: "", code: STARTER_SKETCH } }));
          }}
        >
          <option value="none">Nothing (color only)</option>
          <option value="model">A 3D model</option>
          <option value="sketch">A p5.js sketch</option>
        </select>
      </Field>
      {shown === "model" && layer?.kind === "model" ? (
        <>
          <ModelFields target="background" content={layer.model} {...props} />
          <ModelPanel onModel={props.addBackgroundModel} label="Replace with another .glb…" />
        </>
      ) : shown === "model" ? (
        <ModelPanel onModel={props.addBackgroundModel} label="Upload a .glb for the background…" />
      ) : null}
      {shown === "sketch" ? <SketchSettings {...props} /> : null}
    </div>
  );
}

const STARTER_SKETCH = `// p5.js, global mode: paste from editor.p5js.org or write here.
// mouseX and mouseY follow the cursor (on phones they follow the scroll).
// seasons.scroll is 0 at the top of the page and 1 at the end.
function setup() {
  createCanvas(windowWidth, windowHeight);
  noStroke();
}

function draw() {
  clear();
  fill(159, 191, 138, 60);
  circle(mouseX, mouseY, 240 + 120 * sin(frameCount * 0.02));
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
`;

interface LibrarySketch {
  id: string;
  name: string;
  code: string;
}

function SketchSettings({ doc, change, sketchError, clearSketchError }: Props) {
  const layer = doc.backgroundLayer?.kind === "sketch" ? doc.backgroundLayer : null;
  const [library, setLibrary] = useState<LibrarySketch[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    api<LibrarySketch[]>("/sketches").then(setLibrary, (e) => setMessage((e as Error).message));
  }, []);
  if (!layer) return null;
  const set = (patch: Partial<typeof layer>, key: string) => {
    clearSketchError();
    change((d) => (d.backgroundLayer?.kind === "sketch" ? { ...d, backgroundLayer: { ...d.backgroundLayer, ...patch } } : d), `sketch:${key}`);
  };
  const inLibrary = library?.find((s) => s.id === layer.sketchId);
  const changedFromLibrary = !!inLibrary && (inLibrary.code !== layer.code || inLibrary.name !== layer.name);

  return (
    <div className="stack" style={{ gap: 6 }}>
      <Field label="From your sketch library">
        <select
          value={layer.sketchId ?? ""}
          onChange={(e) => {
            const s = library?.find((x) => x.id === e.target.value);
            if (s) set({ sketchId: s.id, name: s.name, code: s.code }, "pick");
            else set({ sketchId: null }, "pick");
          }}
        >
          <option value="">(written here)</option>
          {library?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name || "untitled sketch"}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Name">
        <input type="text" value={layer.name} placeholder="untitled sketch" onChange={(e) => set({ name: e.target.value }, "name")} />
      </Field>
      <Field label={`Code (${layer.code.length.toLocaleString("en")} / ${MAX_SKETCH_CODE.toLocaleString("en")} characters)`}>
        <textarea className="sketch-code" spellCheck={false} value={layer.code} onChange={(e) => set({ code: e.target.value.slice(0, MAX_SKETCH_CODE) }, "code")} />
      </Field>
      {sketchError ? <span className="small error">Sketch error: {sketchError}</span> : null}
      <div className="row">
        <button
          onClick={async () => {
            try {
              const saved = layer.sketchId && inLibrary
                ? await api<LibrarySketch>(`/sketches/${layer.sketchId}`, { method: "PUT", body: { name: layer.name, code: layer.code } })
                : await api<LibrarySketch>("/sketches", { body: { name: layer.name, code: layer.code } });
              setLibrary((cur) => [saved, ...(cur ?? []).filter((s) => s.id !== saved.id)]);
              set({ sketchId: saved.id }, "saved");
              setMessage(inLibrary ? "Library copy updated. Other seasons keep their own copy until you pick it again." : "Saved to your sketch library.");
            } catch (e) {
              setMessage((e as Error).message);
            }
          }}
        >
          {inLibrary ? (changedFromLibrary ? "Update library copy" : "In library") : "Save to library"}
        </button>
        {inLibrary ? (
          <button
            className="quiet"
            onClick={async () => {
              if (!confirm(`Remove "${inLibrary.name || "untitled sketch"}" from the library? Seasons that use it keep their copy.`)) return;
              try {
                await api(`/sketches/${inLibrary.id}`, { method: "DELETE" });
                setLibrary((cur) => cur?.filter((s) => s.id !== inLibrary.id) ?? null);
                set({ sketchId: null }, "removed");
              } catch (e) {
                setMessage((e as Error).message);
              }
            }}
          >
            Remove from library
          </button>
        ) : null}
      </div>
      <span className="small muted">
        {message ??
          "The sketch runs in a sealed frame: it cannot see the page, your sign-in or the editor. It fills the screen behind all items. With reduced motion on, visitors see its first frame only. Changes show on the public page after Publish."}
      </span>
    </div>
  );
}

function ScatterSettings({ doc, scatter, layout }: Props) {
  const s = doc.scatter ?? DEFAULT_SCATTER;
  const [seed, setSeed] = useState(s.seed);
  const [min, setMin] = useState(s.minScale);
  const [max, setMax] = useState(s.maxScale);
  useEffect(() => {
    setSeed(s.seed);
    setMin(s.minScale);
    setMax(s.maxScale);
  }, [s.seed, s.minScale, s.maxScale]);
  const run = (nextSeed: number) => {
    setSeed(nextSeed);
    scatter({ seed: nextSeed, minScale: Math.min(min, max), maxScale: Math.max(min, max) });
  };
  return (
    <div className="stack">
      <p className="tools-heading">random layout</p>
      <p className="small muted">
        Places every unlocked item on the {layout} page at random. Photos, videos, stickers and 3D models also get a random size. Lock the items you want to keep, then try another seed. The same seed always gives the same layout. Undo goes back.
      </p>
      <div className="grid2">
        <Field label="Seed">
          <NumberInput value={seed} min={0} step={1} digits={0} onChange={(n) => setSeed(Math.min(2 ** 31 - 1, Math.round(n)))} />
        </Field>
        <span />
        <Field label="Smallest size ×">
          <NumberInput value={min} min={0.1} step={0.1} digits={2} onChange={(n) => setMin(Math.min(5, n))} />
        </Field>
        <Field label="Largest size ×">
          <NumberInput value={max} min={0.1} step={0.1} digits={2} onChange={(n) => setMax(Math.min(5, n))} />
        </Field>
      </div>
      <div className="row">
        <button onClick={() => run(seed)}>Scatter with this seed</button>
        <button onClick={() => run(Math.floor(Math.random() * 1_000_000))}>New seed</button>
      </div>
      <span className="small muted">
        Size 1× is the width a new photo gets ({layout === "desktop" ? 360 : 180} units). Items spread over at least the minimum page length ({layout === "desktop" ? doc.desktopHeight : doc.mobileHeight}); with many items the page grows so they don&apos;t pile up. The Shuffle button at the top does the same with a new seed.
      </span>
    </div>
  );
}

/** Settings for a 3D model, on an item or on the background. */
function ModelFields({ target, content, setModelContent, redrawPoster }: Props & { target: string; content: ModelContent }) {
  const set = (patch: Partial<ModelContent>, field: string) => setModelContent(target, patch, `model:${target}:${field}`);
  const axis = (i: 0 | 1 | 2, deg: number) => {
    const r = [...content.rotation] as [number, number, number];
    r[i] = normalizeRotation(deg);
    set({ rotation: r }, `rot${i}`);
  };
  return (
    <div className="stack" style={{ gap: 6 }}>
      <Field label="Description (for screen readers)">
        <input type="text" value={content.alt} placeholder="Describe the model" onChange={(e) => set({ alt: e.target.value }, "alt")} />
      </Field>
      <Field label={`Size in its box: ${content.scale.toFixed(2)}×`}>
        <input type="range" min={0.2} max={3} step={0.01} value={content.scale} onChange={(e) => set({ scale: Number(e.target.value) }, "scale")} />
      </Field>
      <div className="grid2">
        <Field label="Tilt (x) °">
          <NumberInput value={content.rotation[0]} step={5} onChange={(n) => axis(0, n)} />
        </Field>
        <Field label="Turn (y) °">
          <NumberInput value={content.rotation[1]} step={5} onChange={(n) => axis(1, n)} />
        </Field>
        <Field label="Roll (z) °">
          <NumberInput value={content.rotation[2]} step={5} onChange={(n) => axis(2, n)} />
        </Field>
        <Field label={`Spin: ${content.spin}°/s`}>
          <input type="range" min={-90} max={90} step={1} value={content.spin} onChange={(e) => set({ spin: Number(e.target.value) }, "spin")} />
        </Field>
      </div>
      <label className="row small">
        <input type="checkbox" checked={content.follow} onChange={(e) => set({ follow: e.target.checked }, "follow")} />
        Turn toward the cursor (with scroll on phones)
      </label>
      {content.hasAnimation ? (
        <label className="row small">
          <input type="checkbox" checked={content.animate} onChange={(e) => set({ animate: e.target.checked }, "animate")} />
          Play its animation
        </label>
      ) : null}
      <div className="row">
        <button onClick={() => redrawPoster(target, content)} title="The poster shows while the model loads, and instead of it where WebGL is missing">
          {content.posterMediaId ? "Update poster" : "Make poster"}
        </button>
        <span className="small muted size-report">{formatBytes(content.bytes)}</span>
      </div>
      <span className="small muted">Spin, follow and animation run on the public page and in Preview, not in the editor. With reduced motion on, the model stays still.</span>
    </div>
  );
}

/** Changes the item's placement in one layout. */
function patchPlacement(item: Item, layout: Layout, patch: Partial<Placement>): Item {
  if (layout === "desktop") return { ...item, desktop: { ...item.desktop, ...patch } };
  return item.mobile ? { ...item, mobile: { ...item.mobile, ...patch } } : item;
}

function PlacementFields({ item, p, layout, updateItem }: { item: Item; p: Placement; layout: Layout; updateItem: Props["updateItem"] }) {
  const set = (patch: Partial<Placement>) => updateItem((i) => patchPlacement(i, layout, patch), `place:${layout}:${item.id}:${Object.keys(patch)[0]}`);
  return (
    <div className="grid2">
      <Field label="x">
        <NumberInput value={p.x} onChange={(x) => set({ x })} />
      </Field>
      <Field label="y">
        <NumberInput value={p.y} onChange={(y) => set({ y })} />
      </Field>
      <Field label="width">
        <NumberInput value={p.w} min={1} onChange={(w) => set({ w })} />
      </Field>
      <Field label="height">
        <NumberInput value={p.h} min={1} onChange={(h) => set({ h })} />
      </Field>
      <Field label="rotation °">
        <NumberInput value={p.rotation} onChange={(r) => set({ rotation: normalizeRotation(r) })} />
      </Field>
    </div>
  );
}

function CropControls({ item, p, cropping, setCropping, updateItem }: { item: PhotoItem; p: Placement | null; cropping: boolean; setCropping: (on: boolean) => void; updateItem: Props["updateItem"] }) {
  const c = item.content.crop ?? NO_CROP;
  const setCrop = (crop: Crop | null, key: string) => updateItem((i) => (i.type === "photo" ? { ...i, content: { ...i.content, crop } } : i), key);
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row">
        <button className={cropping ? "primary" : ""} aria-pressed={cropping} onClick={() => setCropping(!cropping)} disabled={!p || p.locked}>
          {cropping ? "Done cropping" : "Crop"}
        </button>
        <button className="quiet" disabled={!isCropped(item.content.crop)} onClick={() => setCrop(null, `crop:${item.id}:reset`)}>
          Reset crop
        </button>
      </div>
      <Field label={`Zoom: ${c.zoom.toFixed(2)}×`}>
        <input
          type="range"
          min={1}
          max={MAX_CROP_ZOOM}
          step={0.01}
          value={c.zoom}
          disabled={!p}
          onChange={(e) => p && setCrop(zoomCrop(c, item.content.width, item.content.height, p.w, p.h, Number(e.target.value)), `crop:${item.id}:zoom`)}
        />
      </Field>
      <span className="small muted">
        {cropping
          ? "Drag the photo to choose what shows. Scroll or use Zoom to zoom. Esc, Enter or Done cropping when done."
          : "Double-click the photo, or press Crop, to crop it: drag to move it inside its box, scroll or use Zoom to zoom."}
      </span>
    </div>
  );
}

function RouteSettings({ item, updateItem, change, swatches, linked }: { item: RouteItem; updateItem: Props["updateItem"]; change: Props["change"]; swatches: string[]; linked: number }) {
  const c = item.content;
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const set = (patch: Partial<RouteItem["content"]>, field: string) =>
    updateItem((i) => ({ ...i, content: { ...(i as RouteItem).content, ...patch } }) as Item, `content:${item.id}:${field}`);
  // Adding, moving and removing stops renumbers them; items linked to a stop follow it.
  const editStops = (order: number[], added?: RouteItem["content"]["stops"][number]) =>
    change((d) => setRouteStops(d, item.id, order.map((old) => (old < 0 ? added! : c.stops[old])), order));
  const indexes = () => c.stops.map((_, i) => i);
  const moveStop = (index: number, by: -1 | 1) => {
    const order = indexes();
    [order[index], order[index + by]] = [order[index + by], order[index]];
    editStops(order);
  };
  const removeStop = (index: number) => editStops(indexes().filter((i) => i !== index));
  const [routing, setRouting] = useState<"roads" | "rail" | null>(null);
  // Asks for the path along roads or railways through the stops and saves it as the drawn line.
  const follow = async (mode: "roads" | "rail") => {
    setRouting(mode);
    setMessage(null);
    try {
      const { line } = await api<{ line: [number, number][] }>("/directions", { body: { stops: c.stops, mode } });
      set({ line, follow: mode }, "line");
      setMessage(
        mode === "rail"
          ? "The line now follows the railway between stops. If it takes a different line than your train did, add a stop (a station) on yours."
          : "The line now follows the fastest driving route between stops. If you took a different road, add a stop on it.",
      );
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setRouting(null);
    }
  };
  const addStop = (p: { label: string; lat: number; lon: number }) => {
    editStops([...indexes(), -1], { name: p.label || `stop ${c.stops.length + 1}`, lat: p.lat, lon: p.lon });
    setMessage(null);
  };
  return (
    <>
      <p className="small muted">
        Place this band where the route should play. While the page scrolls through it, the map stays on screen and the route draws in. Link items to stops (in their settings) to move the map to a stop.
      </p>
      <Field label={`Stops (${c.stops.length})${c.line.length ? `, path of ${c.line.length} points` : ""}`}>
        <div className="route-stops">
          {c.stops.map((stop, index) => (
            <div key={index} className="route-stop">
              <span className="small muted">{index + 1}</span>
              <input
                type="text"
                value={stop.name}
                aria-label={`Stop ${index + 1} name`}
                onChange={(e) => set({ stops: c.stops.map((s, i) => (i === index ? { ...s, name: e.target.value } : s)) }, `stop${index}`)}
              />
              <button className="quiet" title="Move up" aria-label={`Move stop ${index + 1} up`} disabled={index === 0} onClick={() => moveStop(index, -1)}>
                ↑
              </button>
              <button className="quiet" title="Move down" aria-label={`Move stop ${index + 1} down`} disabled={index === c.stops.length - 1} onClick={() => moveStop(index, 1)}>
                ↓
              </button>
              <button className="quiet" title="Remove" aria-label={`Remove stop ${index + 1}`} disabled={c.stops.length === 1} onClick={() => removeStop(index)}>
                ×
              </button>
            </div>
          ))}
        </div>
      </Field>
      {c.stops.length < ROUTE_MAX_STOPS ? (
        <Field label="Add a stop at the end">
          <PlaceSearch onPick={addStop} onError={setMessage} label="Search" />
        </Field>
      ) : null}
      <div className="stack" style={{ gap: 4 }}>
        {c.line.length ? (
          <span className="small muted">
            The line follows {c.follow === "rail" ? "the railway" : c.follow === "roads" ? "roads" : "the path from an imported file"}. After adding or moving stops, follow again to update it.
          </span>
        ) : null}
        <div className="row" style={{ flexWrap: "wrap" }}>
          <button disabled={c.stops.length < 2 || routing !== null} onClick={() => follow("roads")}>
            {routing === "roads" ? "Finding roads…" : "Follow roads"}
          </button>
          <button disabled={c.stops.length < 2 || routing !== null} onClick={() => follow("rail")}>
            {routing === "rail" ? "Finding the railway…" : "Follow railway"}
          </button>
          {c.line.length ? <button onClick={() => set({ line: [], follow: undefined }, "line")}>Use straight lines</button> : null}
        </div>
      </div>
      <div className="row">
        <button onClick={() => input.current?.click()}>Replace with another file…</button>
        <input
          ref={input}
          type="file"
          hidden
          accept=".geojson,.json,application/geo+json,application/json"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              const { stops, line } = parseRouteGeoJSON(JSON.parse(await file.text()));
              set({ stops, line, follow: undefined }, "geojson");
              setMessage(`Loaded ${stops.length} stops. Links to stops keep their numbers.`);
            } catch (err) {
              setMessage(err instanceof SyntaxError ? "That file is not valid JSON." : (err as Error).message);
            }
          }}
        />
      </div>
      {message ? <span className="small muted">{message}</span> : null}
      <Field label="Route color">
        <ColorPicker label="Route color" value={c.color} swatches={swatches} onChange={(color) => set({ color }, "color")} />
      </Field>
      <Field label={(c.drawStart ?? 0) > 0 ? `Line starts drawing ${Math.round((c.drawStart ?? 0) * 100)}% of the way through the band` : "Line starts drawing as soon as the map pins"}>
        <input
          type="range"
          min={0}
          max={90}
          step={1}
          value={Math.round((c.drawStart ?? 0) * 100)}
          aria-label="When the line starts drawing"
          onChange={(e) => set({ drawStart: Number(e.target.value) / 100 }, "drawStart")}
        />
      </Field>
      {linked > 0 ? (
        <div className="stack">
          <button type="button" onClick={() => change((d) => alignAllToRoute(d, item.id))}>
            Line up {linked === 1 ? "the linked item" : `the ${linked} linked items`} with their stops
          </button>
          <span className="small muted">After changing the band, the stops or when the line starts, this moves each linked item so it reaches mid-screen as the line reaches its stop.</span>
        </div>
      ) : null}
      <Field label="Style">
        <select value={c.style ?? "map"} onChange={(e) => set({ style: e.target.value as "map" | "line" }, "style")}>
          <option value="map">Map: land, stops and the route</option>
          <option value="line">Line only: just the route drawing in</option>
        </select>
      </Field>
      {c.style === "line" ? (
        <Field label="The route ahead">
          <select value={c.ahead ?? "faint"} onChange={(e) => set({ ahead: e.target.value as "faint" | "hidden" }, "ahead")}>
            <option value="faint">Faint: a grey dashed line and grey stops</option>
            <option value="hidden">Hidden: the line draws in from nothing</option>
          </select>
        </Field>
      ) : null}
      <label className="row small">
        <input type="checkbox" checked={c.labels ?? false} onChange={(e) => set({ labels: e.target.checked }, "labels")} />
        Place names (each appears when the line reaches it, clear of the line)
      </label>
      <div className="grid2">
        <Field label={`Rotate map: ${c.angle ?? 0}°`}>
          <input type="range" min={-180} max={180} step={5} value={c.angle ?? 0} onChange={(e) => set({ angle: Number(e.target.value) }, "angle")} />
        </Field>
        <Field label={`Line thickness: ${c.lineWidth ?? 3.5}`}>
          <input type="range" min={1} max={16} step={0.5} value={c.lineWidth ?? 3.5} onChange={(e) => set({ lineWidth: Number(e.target.value) }, "lineWidth")} />
        </Field>
      </div>
      {(c.style ?? "map") === "map" ? (
        <label className="row small">
          <input type="checkbox" checked={c.borders} onChange={(e) => set({ borders: e.target.checked }, "borders")} />
          Borders (countries, US states)
        </label>
      ) : null}
    </>
  );
}

function ItemSettings(props: Props & { item: Item }) {
  const { item, doc, updateItem, change, layer, duplicate, remove, layout, setMobileVisible } = props;
  const p = placementOf(item, layout);
  const locked = !!p?.locked;
  const content = <C extends Item>(patch: Partial<C["content"]>, field: string) =>
    updateItem((i) => ({ ...i, content: { ...i.content, ...patch } }) as Item, `content:${item.id}:${field}`);

  return (
    <div className="stack">
      <p className="tools-heading">{item.type === "quote" && item.content.binding ? item.content.binding : item.type === "model_3d" ? "3D model" : item.type === "playlist" && item.content.kind === "track" ? "song" : item.type.replace("_", " ")}</p>

      {item.type === "photo" ? (
        <>
          <Field label="Alt text (for screen readers)">
            <textarea rows={3} value={item.content.alt} placeholder="Describe the photo" onChange={(e) => content({ alt: e.target.value }, "alt")} />
          </Field>
          <Field label="Fit">
            <select value={item.content.fit} onChange={(e) => content({ fit: e.target.value as "cover" | "contain" }, "fit")}>
              <option value="cover">Crop to fill the box</option>
              <option value="contain">Show the whole photo</option>
            </select>
          </Field>
          {item.content.fit === "cover" ? <CropControls item={item} p={p} cropping={props.cropping} setCropping={props.setCropping} updateItem={updateItem} /> : null}
          <div className="stack" style={{ gap: 4 }}>
            <label className="row small">
              <input
                type="checkbox"
                checked={!!item.content.parallax && item.content.fit === "cover"}
                onChange={(e) => content<PhotoItem>(e.target.checked ? { parallax: true, fit: "cover" } : { parallax: undefined }, "parallax")}
              />
              Parallax background
            </label>
            <span className="small muted">
              {item.content.parallax && item.content.fit === "cover"
                ? "On the page, the photo fills the screen and stays put while the page scrolls past this box, like a view through a window. The crop applies to the screen-sized photo. Try it in Preview."
                : "Show the photo like a fixed background seen through this box as the page scrolls. Turning this on sets Fit to \"Crop to fill the box\"."}
            </span>
          </div>
          <div className="row">
            <button
              onClick={() => {
                const { width, height } = item.content;
                updateItem((i) => {
                  const cur = placementOf(i, layout);
                  return cur ? patchPlacement(i, layout, { h: Math.round(((cur.w * height) / width) * 10) / 10 }) : i;
                });
              }}
            >
              Original aspect ratio
            </button>
            <label className="row small">
              <input
                type="checkbox"
                checked={doc.coverItemId === item.id}
                onChange={(e) => change((d) => ({ ...d, coverItemId: e.target.checked ? item.id : null }))}
              />
              Cover image
            </label>
          </div>
        </>
      ) : null}

      {item.type === "quote" ? (
        <>
          <Field label="Shows">
            <select
              value={item.content.binding ?? "text"}
              onChange={(e) => content({ binding: e.target.value === "text" ? null : (e.target.value as "title" | "subtitle") }, "binding")}
            >
              <option value="text">Its own text</option>
              <option value="title">The season title</option>
              <option value="subtitle">The season subtitle</option>
            </select>
          </Field>
          {item.content.binding ? (
            <p className="small muted">Edit the {item.content.binding} in the season settings (click the empty canvas, or Season on a phone).</p>
          ) : (
            <>
              <Field label="Text (Markdown: **bold** ⌘B, _italic_ ⌘I, [link](https://…); or double-click the text)">
                <MarkdownTextarea rows={6} value={item.content.markdown} onChange={(markdown) => content({ markdown }, "markdown")} />
              </Field>
              <Field label="Source">
                <input type="text" value={item.content.source} onChange={(e) => content({ source: curlTyped(e.target, e.nativeEvent, item.content.source) }, "source")} />
              </Field>
            </>
          )}
          <div className="grid2">
            <Field label="Font">
              <select value={item.content.font} onChange={(e) => content({ font: e.target.value as (typeof QUOTE_FONTS)[number] }, "font")}>
                <option value="serif">EB Garamond</option>
                <option value="mono">IBM Plex Mono</option>
                <option value="sans">Sans-serif</option>
              </select>
            </Field>
            {layout === "desktop" || !p ? (
              <Field label="Size">
                <NumberInput value={item.content.size} min={4} onChange={(size) => content({ size: Math.min(400, size) }, "size")} />
              </Field>
            ) : (
              <Field label="Size on mobile">
                <NumberInput
                  value={quoteSize(item, layout, p)}
                  min={2}
                  onChange={(n) => updateItem((i) => patchPlacement(i, "mobile", { textSize: Math.min(400, n) }), `place:mobile:${item.id}:textSize`)}
                />
              </Field>
            )}
            <Field label="Align">
              <select value={item.content.align} onChange={(e) => content({ align: e.target.value as "left" | "center" | "right" }, "align")}>
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </Field>
            <Field label="Color">
              <ColorPicker label="Text color" value={item.content.color} swatches={docColors(doc)} onChange={(color) => content({ color }, "color")} />
            </Field>
          </div>
        </>
      ) : null}

      {item.type === "playlist" ? (
        <>
          <Field label="Title">
            <input type="text" value={item.content.title} onChange={(e) => content({ title: e.target.value }, "title")} />
          </Field>
          <Field label="Caption">
            <input type="text" placeholder={item.content.kind === "track" ? "the artist, or why this song" : "for walking home"} value={item.content.caption} onChange={(e) => content({ caption: e.target.value }, "caption")} />
          </Field>
          <Field label="Player color">
            <select value={item.content.theme ?? "cover"} onChange={(e) => content({ theme: e.target.value as "cover" | "dark" }, "theme")}>
              <option value="cover">From the cover art</option>
              <option value="dark">Dark</option>
            </select>
          </Field>
          <a className="small" href={item.content.url} target="_blank" rel="noreferrer">
            Open on Spotify
          </a>
        </>
      ) : null}

      {item.type === "video" ? (
        <>
          <Field label="Description (for screen readers)">
            <textarea rows={3} value={item.content.alt} placeholder="Describe the video" onChange={(e) => content({ alt: e.target.value }, "alt")} />
          </Field>
          <Field label="Fit">
            <select value={item.content.fit} onChange={(e) => content({ fit: e.target.value as "cover" | "contain" }, "fit")}>
              <option value="cover">Crop to fill the box</option>
              <option value="contain">Show the whole video</option>
            </select>
          </Field>
          <p className="small muted">
            Loops without sound. {item.content.hasAudio ? "Visitors can turn sound on." : "This video has no sound."} {Math.round(item.content.duration)} s.
          </p>
        </>
      ) : null}

      {item.type === "sticker" ? (
        <Field label="Description (empty if decorative)">
          <input type="text" value={item.content.alt} onChange={(e) => content({ alt: e.target.value }, "alt")} />
        </Field>
      ) : null}

      {item.type === "video" || item.type === "sticker" ? (
        <div className="row">
          <button
            onClick={() => {
              const { width, height } = item.content;
              updateItem((i) => {
                const cur = placementOf(i, layout);
                return cur ? patchPlacement(i, layout, { h: Math.round(((cur.w * height) / width) * 10) / 10 }) : i;
              });
            }}
          >
            Original aspect ratio
          </button>
        </div>
      ) : null}

      {item.type === "shape" ? (
        <>
          <Field label="Shape">
            <select value={item.content.shape} onChange={(e) => content({ shape: e.target.value as ShapeKind }, "shape")}>
              {SHAPES.map((sh) => (
                <option key={sh} value={sh}>
                  {sh === "rounded" ? "rounded square" : sh}
                </option>
              ))}
            </select>
          </Field>
          <label className="row small">
            <input type="checkbox" checked={item.content.fill !== null} onChange={(e) => content({ fill: e.target.checked ? "#1d1d1b" : null }, "fill-on")} />
            Fill
          </label>
          {item.content.fill !== null ? (
            <Field label="Fill color">
              <ColorPicker label="Fill color" value={item.content.fill} swatches={docColors(doc)} onChange={(fill) => content({ fill }, "fill")} />
            </Field>
          ) : null}
          <Field label={`Outline: ${item.content.strokeWidth}`}>
            <input type="range" min={0} max={30} step={0.5} value={item.content.strokeWidth} onChange={(e) => content({ strokeWidth: Number(e.target.value) }, "strokeWidth")} />
          </Field>
          {item.content.strokeWidth > 0 ? (
            <Field label="Outline color">
              <ColorPicker label="Outline color" value={item.content.stroke} swatches={docColors(doc)} onChange={(stroke) => content({ stroke }, "stroke")} />
            </Field>
          ) : null}
        </>
      ) : null}

      {item.type === "map" ? (
        <>
          <Field label="Label">
            <input type="text" value={item.content.label} onChange={(e) => content({ label: e.target.value }, "label")} />
          </Field>
          <Field label={`Zoom: ${item.content.zoom} (0 = world)`}>
            <input
              type="range"
              min={MAP_ZOOM_MIN}
              max={MAP_ZOOM_MAX}
              step={0.25}
              value={item.content.zoom}
              onChange={(e) => content({ zoom: Number(e.target.value) }, "zoom")}
            />
          </Field>
          <Field label={`Rotate map: ${item.content.angle ?? 0}°`}>
            <input type="range" min={-180} max={180} step={5} value={item.content.angle ?? 0} onChange={(e) => content({ angle: Number(e.target.value) }, "angle")} />
          </Field>
          <div className="grid2">
            <Field label="Latitude">
              <NumberInput value={item.content.lat} step={0.01} onChange={(lat) => Math.abs(lat) <= 85 && content({ lat }, "lat")} />
            </Field>
            <Field label="Longitude">
              <NumberInput value={item.content.lon} step={0.01} onChange={(lon) => Math.abs(lon) <= 180 && content({ lon }, "lon")} />
            </Field>
          </div>
          <label className="row small">
            <input type="checkbox" checked={item.content.borders} onChange={(e) => content({ borders: e.target.checked }, "borders")} />
            Borders (countries, US states)
          </label>
        </>
      ) : null}

      {item.type === "voice_note" ? (
        <>
          <Field label="Caption">
            <input type="text" value={item.content.caption} placeholder="optional" onChange={(e) => content({ caption: e.target.value }, "caption")} />
          </Field>
          <p className="small muted">{formatDuration(item.content.duration)}. Plays only when a visitor presses play.</p>
        </>
      ) : null}

      {item.type === "route" ? <RouteSettings item={item} updateItem={updateItem} change={change} swatches={docColors(doc)} linked={doc.items.filter((i) => i.routeStop?.routeId === item.id).length} /> : null}

      {item.type === "model_3d" ? <ModelFields {...props} target={item.id} content={item.content} /> : null}

      {item.type === "quote" ? (
        <Field label="Type effect (public page and Preview)">
          <select value={item.content.effect ?? "none"} onChange={(e) => content({ effect: e.target.value as QuoteEffect }, "effect")}>
            {QUOTE_EFFECTS.map((fx) => (
              <option key={fx} value={fx}>
                {{ none: "None", repel: "Letters move away from the cursor", wave: "Letters ripple as the page scrolls", gather: "Letters gather mid-screen", typewriter: "Typewriter: types in when it scrolls into view" }[fx]}
              </option>
            ))}
          </select>
        </Field>
      ) : null}

      {item.type !== "route" ? (
        <Field label={`Follow the cursor: ${item.follow ? `${Math.round(item.follow * 100)}%` : "off"}`}>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={item.follow ?? 0}
            onChange={(e) => {
              const v = Number(e.target.value);
              updateItem((i) => ({ ...i, follow: v > 0 ? v : undefined }), `follow:${item.id}`);
            }}
          />
          <span className="small muted">Drifts toward the cursor, up to 40 units at 100%. On phones it moves with scroll.</span>
        </Field>
      ) : null}

      {item.type !== "route" && doc.items.some((i) => i.type === "route") ? (
        <Field label="Route stop (marks it on the map while this item is mid-screen)">
          <select
            value={item.routeStop ? `${item.routeStop.routeId}:${item.routeStop.index}` : ""}
            onChange={(e) => {
              const [routeId, index] = e.target.value.split(":");
              const routeStop = e.target.value ? { routeId, index: Number(index) } : null;
              // Linking moves the item to where the line reaches the stop: the map stays still.
              change((d) => alignToRouteStop({ ...d, items: d.items.map((i) => (i.id === item.id ? { ...i, routeStop } : i)) }, item.id));
            }}
          >
            <option value="">none</option>
            {doc.items
              .filter((i): i is RouteItem => i.type === "route")
              .map((route, n, all) => (
                <optgroup key={route.id} label={all.length > 1 ? `route map ${n + 1}` : "route map"}>
                  {route.content.stops.map((stop, index) => (
                    <option key={index} value={`${route.id}:${index}`}>
                      {index + 1}. {stop.name}
                    </option>
                  ))}
                </optgroup>
              ))}
          </select>
        </Field>
      ) : null}
      {item.type !== "route" && item.routeStop ? (
        <div className="stack">
          <button type="button" onClick={() => change((d) => alignToRouteStop(d, item.id))}>
            Line up with its stop
          </button>
          <span className="small muted">Moves this item up or down so it reaches mid-screen as the line reaches the stop.</span>
        </div>
      ) : null}

      <hr />
      <p className="tools-heading">position on {layout}</p>
      {!p ? (
        <>
          <p className="small muted">Hidden on mobile.</p>
          <div className="row">
            <button onClick={() => setMobileVisible(item.id, true)}>Show on mobile</button>
          </div>
        </>
      ) : locked ? (
        <p className="small muted">Locked. Unlock to move, resize or rotate.</p>
      ) : (
        <PlacementFields item={item} p={p} layout={layout} updateItem={updateItem} />
      )}
      {p ? (
        <label className="row small">
          <input type="checkbox" checked={!!item.mobile} onChange={(e) => setMobileVisible(item.id, e.target.checked)} />
          Show on mobile
        </label>
      ) : null}
      <p className="small muted">Shift while resizing keeps the aspect ratio; Shift while rotating snaps to 15°. Arrow keys nudge. Hold Alt (Option) to measure: distances to the page edges, or to an item you point at, and whether this item is centered. Items snap to the page and to each other (Snap button in the top bar; hold ⌘ or Ctrl to skip once).</p>
{p ? (
      <div className="row">
        <button onClick={() => layer("front")} title="Bring to front">
          To front
        </button>
        <button onClick={() => layer("forward")} title="Bring forward">
          Forward
        </button>
        <button onClick={() => layer("backward")} title="Send backward">
          Backward
        </button>
        <button onClick={() => layer("back")} title="Send to back">
          To back
        </button>
      </div>
      ) : null}
      <div className="row">
        {p ? <button onClick={() => updateItem((i) => patchPlacement(i, layout, { locked: !locked }))}>{locked ? "Unlock" : "Lock"}</button> : null}
        <button onClick={duplicate} title="⌘D">
          Duplicate
        </button>
        <button className="error" onClick={remove}>
          Delete
        </button>
      </div>
    </div>
  );
}

export function Inspector(props: Props) {
  return props.item ? <ItemSettings {...props} item={props.item} /> : <SeasonSettings {...props} />;
}
