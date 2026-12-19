import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  fetchMixer,
  saveMixer,
  type MixerResponse,
  type MixerRoute,
  type MixerState,
} from "../api";
import {
  MIXER_WINDOW,
  clampPage,
  findRoute,
  normalizeMatrix,
  outputLabels,
  pageCount,
  pageOf,
  pageRange,
  removeRoute,
  routeKey,
  seedMixer,
  upsertRoute,
} from "../mixer";
import { MIN_DB, formatDb, stepDb } from "../volume";

type SaveState = "idle" | "saving" | "saved" | "error";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** One short sentence for the status bar; the full error stays in the tooltip. */
function shortError(text: string, max = 120): string {
  const line = text.split(/\r?\n/)[0].trim();
  const sentence = line.match(/^(.{20,}?[.!?])(\s|$)/)?.[1] ?? line;
  return sentence.length > max ? `${sentence.slice(0, max - 1)}…` : sentence;
}

function Pager({
  label,
  page,
  pages,
  onChange,
}: {
  label: string;
  page: number;
  pages: number;
  onChange: (page: number) => void;
}) {
  if (pages <= 1) return null;
  return (
    <span className="mixer-pager">
      <button type="button" aria-label={`Previous ${label}`} disabled={page <= 0} onClick={() => onChange(page - 1)}>
        ‹
      </button>
      <button
        type="button"
        aria-label={`Next ${label}`}
        disabled={page >= pages - 1}
        onClick={() => onChange(page + 1)}
      >
        ›
      </button>
    </span>
  );
}

export function Mixer() {
  const [mixer, setMixer] = useState<MixerResponse | null>(null);
  const [live, setLive] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState({ input: 1, output: 1 });
  const [inPage, setInPage] = useState(0);
  const [outPage, setOutPage] = useState(0);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<MixerState | null>(null);
  const liveRef = useRef<boolean | null>(null);
  const matrixRef = useRef<HTMLDivElement>(null);
  liveRef.current = live;

  useEffect(() => {
    let alive = true;
    fetchMixer().then(
      (response) => {
        if (!alive) return;
        // A saved route may sit outside a smaller channel count now.
        response.state.matrix = normalizeMatrix(
          response.state.matrix,
          response.layout.rxChannels,
          response.layout.txChannels,
        );
        setMixer(response);
        setLive(true);
      },
      (error: unknown) => {
        if (!alive) return;
        setMixer(seedMixer());
        setLive(false);
        setLoadError(messageOf(error));
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  // Send the last slider move when the screen closes.
  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      const state = pending.current;
      if (state && liveRef.current === true) void saveMixer(state).catch(() => {});
    };
  }, []);

  const rxChannels = mixer?.layout.rxChannels ?? 1;
  const txChannels = mixer?.layout.txChannels ?? 1;
  const zoneCount = mixer?.layout.zones?.length ?? 1;

  useEffect(() => {
    setSelected((current) => ({
      input: Math.min(Math.max(1, current.input), rxChannels),
      output: Math.min(Math.max(1, current.output), txChannels),
    }));
    setInPage((page) => clampPage(page, rxChannels));
    setOutPage((page) => clampPage(page, txChannels));
  }, [rxChannels, txChannels]);

  function flush() {
    if (liveRef.current !== true || !pending.current) return;
    const next = pending.current;
    pending.current = null;
    setSaveState("saving");
    void saveMixer(next).then(
      () => {
        setSaveState("saved");
        setSaveError(null);
      },
      (error: unknown) => {
        setSaveState("error");
        setSaveError(messageOf(error));
      },
    );
  }

  function queue(next: MixerState) {
    if (liveRef.current !== true) return;
    pending.current = next;
    setSaveState("saving");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      flush();
    }, 250);
  }

  function applyRoutes(change: (routes: MixerRoute[]) => MixerRoute[]) {
    if (!mixer) return;
    const matrix = normalizeMatrix(change(mixer.state.matrix), rxChannels, txChannels);
    const state = { ...mixer.state, matrix };
    setMixer({ ...mixer, state });
    queue(state);
  }

  function updateSelected(change: Partial<MixerRoute>) {
    const route = findRoute(mixer?.state.matrix ?? [], selected.input, selected.output);
    if (!route) return;
    applyRoutes((routes) => upsertRoute(routes, { ...route, ...change }));
  }

  function connect() {
    applyRoutes((routes) =>
      upsertRoute(routes, { input: selected.input, output: selected.output, level: -12, muted: false }),
    );
  }

  function disconnect() {
    applyRoutes((routes) => removeRoute(routes, selected.input, selected.output));
  }

  function jumpTo(route: MixerRoute) {
    setSelected({ input: route.input, output: route.output });
    setInPage(pageOf(route.input));
    setOutPage(pageOf(route.output));
    matrixRef.current?.scrollTo({ top: 0, left: 0 });
  }

  const outNames = useMemo(
    () => outputLabels(mixer?.layout.speakers ?? [], txChannels),
    [mixer?.layout.speakers, txChannels],
  );

  if (!mixer) {
    return (
      <section className="screen mixer-screen">
        <p className="mixer-empty">Connecting to the mixer...</p>
      </section>
    );
  }

  const routes = mixer.state.matrix;
  const selectedRoute = findRoute(routes, selected.input, selected.output);
  const inPages = pageCount(rxChannels);
  const outPages = pageCount(txChannels);
  const [inStart, inEnd] = pageRange(inPage, rxChannels);
  const [outStart, outEnd] = pageRange(outPage, txChannels);
  const inputRows = Array.from({ length: inEnd - inStart + 1 }, (_, index) => inStart + index);
  const outCols = Array.from({ length: outEnd - outStart + 1 }, (_, index) => outStart + index);
  const selectedOutName = outNames[selected.output - 1] ?? `Out ${selected.output}`;
  const selectedInName = `Dante in ${selected.input}`;
  const faderFill = `${((selectedRoute?.level ?? MIN_DB) - MIN_DB) / (0 - MIN_DB) * 100}%`;

  const mapCounts = new Map<string, number>();
  for (const route of routes) {
    const key = `${pageOf(route.input)}:${pageOf(route.output)}`;
    mapCounts.set(key, (mapCounts.get(key) ?? 0) + 1);
  }

  const statusText =
    live === null
      ? "Connecting to the zone app..."
      : live === false
        ? `Mock desk. Zone app not reachable (${loadError ?? "no answer"}). Changes stay in this browser.`
        : mixer.audio.running
          ? "Audio loop running."
          : `Audio loop stopped${mixer.audio.error ? `: ${shortError(mixer.audio.error)}` : "."}`;
  const saveText =
    live === false
      ? "Local only"
      : saveState === "saving"
        ? "Saving..."
        : saveState === "error"
          ? `Save failed: ${shortError(saveError ?? "unknown error", 100)}`
          : "Saved in the zone app";

  return (
    <section className="screen mixer-screen">
      <header className="mixer-head">
        <div>
          <p className="mixer-kicker">Player-d / Dante patch field</p>
          <h1>Mixer</h1>
        </div>
        <div className="mixer-readout" aria-label="Mixer summary">
          <span>
            <b>{rxChannels}</b> in
          </span>
          <span>
            <b>{txChannels}</b> out
          </span>
          <span>
            <b>{mixer.layout.sampleRate / 1000}</b> kHz
          </span>
          <span>
            <b>{routes.length}</b> routes
          </span>
          <span>
            <b>{zoneCount}</b> {zoneCount === 1 ? "zone" : "zones"}
          </span>
        </div>
      </header>

      <p className="mixer-status" aria-live="polite">
        <span className={`mixer-lamp ${live === true && mixer.audio.running ? "is-on" : ""}`} aria-hidden />
        <span title={mixer.audio.error ?? undefined}>{statusText}</span>
        <span className={`mixer-status-note ${saveState === "error" ? "is-error" : ""}`}>{saveText}</span>
      </p>

      <div className="mixer-desk">
        <section className="mixer-field" aria-label="Dante routing matrix">
          <div className="mixer-window-bar">
            <div className="mixer-window-group">
              <span>
                IN <b>{inStart}–{inEnd}</b> / {rxChannels}
              </span>
              <Pager label="inputs" page={inPage} pages={inPages} onChange={setInPage} />
            </div>
            <div className="mixer-window-group">
              <span>
                OUT <b>{outStart}–{outEnd}</b> / {txChannels}
              </span>
              <Pager label="outputs" page={outPage} pages={outPages} onChange={setOutPage} />
            </div>
          </div>

          <div className="mixer-matrix-wrap" ref={matrixRef}>
            <div
              className="mixer-matrix"
              style={{ gridTemplateColumns: `56px repeat(${outCols.length}, 22px)` }}
              role="group"
              aria-label={`Dante matrix, inputs ${inStart} to ${inEnd}, outputs ${outStart} to ${outEnd}`}
            >
              <div className="mixer-axis mixer-corner">IN/OUT</div>
              {outCols.map((output) => (
                <div
                  key={output}
                  className={`mixer-axis mixer-out-label ${selected.output === output ? "is-sel" : ""}`}
                  title={`OUT ${output}: ${outNames[output - 1] ?? `Out ${output}`}`}
                >
                  {output}
                </div>
              ))}
              {inputRows.map((input) => (
                <Fragment key={input}>
                  <div
                    className={`mixer-axis mixer-in-label ${selected.input === input ? "is-sel" : ""}`}
                    title={`IN ${input}: Dante input ${input}`}
                  >
                    IN {input}
                  </div>
                  {outCols.map((output) => {
                    const route = findRoute(routes, input, output);
                    const picked = selected.input === input && selected.output === output;
                    const classes = [
                      "mixer-cell",
                      route ? "has-route" : "",
                      route?.muted ? "is-muted" : "",
                      selected.input === input ? "is-row" : "",
                      selected.output === output ? "is-col" : "",
                      picked ? "is-picked" : "",
                    ]
                      .filter(Boolean)
                      .join(" ");
                    const description = route
                      ? `IN ${input} to OUT ${output}, ${route.muted ? "muted" : formatDb(route.level)}`
                      : `IN ${input} to OUT ${output}, open`;
                    return (
                      <button
                        key={output}
                        type="button"
                        className={classes}
                        aria-label={description}
                        title={description}
                        onClick={() => setSelected({ input, output })}
                      />
                    );
                  })}
                </Fragment>
              ))}
            </div>
          </div>
          <p className="mixer-foot">
            Click a junction, then connect it in the panel. Copper pad = routed, hollow pad = muted, small dot = open.
            The window shows {MIXER_WINDOW} channels at a time; use the pager or the map to move through all{" "}
            {rxChannels} × {txChannels} junctions. Each route is capped by the master level of the zone that owns its
            output.
          </p>
        </section>

        <aside className="mixer-side">
          <section className="mixer-panel" aria-label="Selected junction">
            <div className="mixer-panel-head">
              <span>Junction</span>
              <b>{selectedRoute ? "Routed" : "Open"}</b>
            </div>
            <p className="mixer-pair">
              IN {selected.input} <i>→</i> OUT {selected.output}
            </p>
            <p className="mixer-pair-sub">
              {selectedInName} → {selectedOutName}
            </p>

            {selectedRoute ? (
              <>
                <div className="mixer-level-readout">
                  <strong>{formatDb(selectedRoute.level)}</strong>
                  <span>{selectedRoute.muted ? "Muted" : "Route level"}</span>
                </div>
                <div className="mixer-fader">
                  <input
                    type="range"
                    min={MIN_DB}
                    max={0}
                    step={1}
                    value={selectedRoute.level}
                    aria-label={`Level from IN ${selected.input} to OUT ${selected.output}`}
                    aria-valuetext={formatDb(selectedRoute.level)}
                    style={{ "--mx-level": faderFill } as CSSProperties}
                    onChange={(event) => updateSelected({ level: Number(event.target.value) })}
                  />
                  <div className="mixer-ticks" aria-hidden>
                    <span>-60</span>
                    <span>-30</span>
                    <span>-12</span>
                    <span>0 dB</span>
                  </div>
                </div>
                <div className="mixer-actions">
                  <button
                    type="button"
                    className="mixer-btn"
                    disabled={selectedRoute.level <= MIN_DB}
                    onClick={() => updateSelected({ level: stepDb(selectedRoute.level, -1) })}
                  >
                    −1 dB
                  </button>
                  <button
                    type="button"
                    className={`mixer-btn ${selectedRoute.muted ? "is-on" : ""}`.trim()}
                    aria-pressed={selectedRoute.muted}
                    onClick={() => updateSelected({ muted: !selectedRoute.muted })}
                  >
                    {selectedRoute.muted ? "Unmute" : "Mute"}
                  </button>
                  <button
                    type="button"
                    className="mixer-btn"
                    disabled={selectedRoute.level >= 0}
                    onClick={() => updateSelected({ level: stepDb(selectedRoute.level, 1) })}
                  >
                    +1 dB
                  </button>
                </div>
                <div className="mixer-actions">
                  <button type="button" className="mixer-btn danger wide" onClick={disconnect}>
                    Disconnect route
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="mixer-empty">No wire at this junction.</p>
                <div className="mixer-actions">
                  <button type="button" className="mixer-btn primary wide" onClick={connect}>
                    Connect at {formatDb(-12)}
                  </button>
                </div>
              </>
            )}
            <p className="mixer-note">
              {live === false
                ? "Test build: this desk is mock data. The real matrix comes from /api/mixer."
                : "Saved in the zone app. The audio loop reads the matrix on the next block."}
            </p>
          </section>

          {inPages > 1 || outPages > 1 ? (
            <section className="mixer-panel" aria-label="Matrix map">
              <div className="mixer-panel-head">
                <span>Map</span>
                <b>
                  {inPages} × {outPages} blocks
                </b>
              </div>
              <div className="mixer-map" style={{ gridTemplateColumns: `repeat(${outPages}, 14px)` }}>
                {Array.from({ length: inPages }, (_, row) =>
                  Array.from({ length: outPages }, (_, col) => {
                    const count = mapCounts.get(`${row}:${col}`) ?? 0;
                    const [a, b] = pageRange(row, rxChannels);
                    const [c, d] = pageRange(col, txChannels);
                    const active = row === inPage && col === outPage;
                    return (
                      <button
                        key={`${row}:${col}`}
                        type="button"
                        className={`${count > 0 ? "has-routes" : ""} ${active ? "is-active" : ""}`.trim()}
                        title={`IN ${a}–${b} × OUT ${c}–${d}: ${count} route${count === 1 ? "" : "s"}`}
                        aria-label={`Show inputs ${a} to ${b} and outputs ${c} to ${d}, ${count} routes`}
                        onClick={() => {
                          setInPage(row);
                          setOutPage(col);
                          matrixRef.current?.scrollTo({ top: 0, left: 0 });
                        }}
                      />
                    );
                  }),
                )}
              </div>
              <div className="mixer-map-legend">
                <span>IN 1–{rxChannels}</span>
                <span>OUT 1–{txChannels}</span>
              </div>
            </section>
          ) : null}

          <section className="mixer-panel" aria-label="Patch list">
            <div className="mixer-panel-head">
              <span>Patch list</span>
              <b>{routes.length}</b>
            </div>
            {routes.length === 0 ? (
              <p className="mixer-empty">
                No routes. Local players still feed the primary zone mixer. Dante inputs reach the outputs only through
                this matrix.
              </p>
            ) : (
              <ul className="mixer-routes-list">
                {routes.map((route) => (
                  <li key={routeKey(route.input, route.output)}>
                    <button
                      type="button"
                      className={`mixer-route-row ${
                        selected.input === route.input && selected.output === route.output ? "is-sel" : ""
                      }`.trim()}
                      onClick={() => jumpTo(route)}
                    >
                      <span className="mixer-route-pair">
                        IN {route.input} <i>→</i> OUT {route.output}
                      </span>
                      <span className="mixer-route-db">{route.muted ? "MUTE" : formatDb(route.level)}</span>
                      <span className="mixer-route-name">{outNames[route.output - 1] ?? `Out ${route.output}`}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </section>
  );
}
