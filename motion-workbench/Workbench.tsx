import { Component, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { CHESTS, CHEST_FAMILIES, type ChestFamily } from '../src/assets/chests';
import { humanFighters } from '../src/assets/human-fighters';
import { AMBIENT_PERIOD_MS } from '../src/components/atmosphere/motion';
import { ANIMATION_PREVIEWS } from '../src/components/battle/animationPreviews';
import { BattleScene } from '../src/components/battle/BattleScene';
import { actionPresentation, battlePresentation } from '../src/components/battle/combatPresentation';
import { KO_END_MS, KO_HOLD_MS, KO_BODY_END_MS } from '../src/components/battle/signature-motion';
import { PREVIEW_ACTIONS, STAGE_ACTION_LABELS, type PreviewAction } from '../src/components/battle/moves';
import { COMBAT_ROSTER } from '../src/components/fighters/combat/roster';
import { CHEST_PRESENTATION_MS } from '../src/components/player/chest-motion';
import {
  NIGHTBLADE_ART, NIGHTBLADE_CLIPS, NIGHTBLADE_DURATIONS, NIGHTBLADE_LAYERS, NIGHTBLADE_MARKERS, nightbladeInput,
  type NightbladeClip, type NightbladeInput, type NightbladeLayer,
} from '../src/components/world/nightblade-performance';
import {
  HOME_RIG_SPECS, homeRigDuration, homeRigInput, isHomeRigFighter, type HomeRigClip, type HomeRigFighter, type HomeRigInput,
} from '../src/components/world/home-rig';
import { sageAtlasSource, type SageLayer } from '../src/components/world/SagePaint';
import { SAGE_DURATION, SAGE_HEAD_SOCKET, SAGE_PAINT_ORDER, SAGE_PARTS, type SageClip } from '../src/components/world/sage-performance';
import { FIGHTERS, getFighter } from '../src/data/fighters';
import type { Side } from '../src/game/battle/types';
import type { FighterId } from '../src/game/types/fighter';
import { NightbladeParts } from './NightbladeParts';
import { HomeRigStage } from './HomeRigStage';
import { NightbladeStage } from './NightbladeStage';
import { usePlayhead } from './playhead';
import { RosterPlanSheet } from './RosterPlanSheet';
import { DiscoveryStage, HomeStage, ResultStage, type DiscoveryKind, type HomeInteraction } from './Stages';

const modes = { home: 'Home', combat: 'Combat', result: 'Results', chest: 'Chest reveal', art: 'Art & Parts' } as const;
type Mode = keyof typeof modes;
const HOME_CLIPS: Record<SageClip, string> = {
  idle: 'Quiet idle', arrival: 'Arrival', acknowledge: 'Acknowledge', focus: 'Prop focus',
  recover: 'Cancel / recover', signature: 'Constellation', ready: 'Ready to deploy',
};
const NIGHTBLADE_LAYER_LABELS: Record<NightbladeLayer, string> = {
  tail: 'Scarf tail', base: 'Torso / legs', head: 'Head / eyes', wrap: 'Scarf wrap',
  bracerArm: 'Bracer arm', shell: 'Bracer shell', bracerHand: 'Bracer hand',
  checkingArm: 'Checking arm', checkingHand: 'Checking hand',
};
const NIGHTBLADE_REST = { clip: 'idle' as NightbladeClip, from: NIGHTBLADE_DURATIONS.focus };
const RIG_CLIPS: Record<HomeRigClip, string> = {
  idle: 'Breathing idle', arrival: 'Arrival', acknowledge: 'Acknowledge', focus: 'Prop hold',
  signature: 'Attack', recover: 'Cancel / recover', ready: 'Ready to deploy',
};
const RIG_REST = { clip: 'idle' as HomeRigClip, from: 0 };
/** The attack's named beats, plus where a held prop settles. */
function rigMarkers(fighter: HomeRigFighter): Marker[] {
  const { prepare, markers } = HOME_RIG_SPECS[fighter];
  return [...markers, { at: prepare, label: 'Prepared hold' }].sort((a, b) => a.at - b.at);
}
const CHEST_REVEALS = { brawler: 'New Brawler', duplicate: 'Duplicate', power: 'Power' } as const;
const SHEET = '/assets/images/fighters/home/sage-source.png';
const ambient = { ambience: true, effects: true, backdrop: true, lettering: true };
const layerLabels = { ambience: 'Atmosphere', effects: 'Accent / hit FX', backdrop: 'Backdrop', lettering: 'Impact text' } as const;
type Marker = { at: number; label: string };

function sourceUrl(id: FighterId) {
  const { source } = humanFighters[id];
  if (typeof source !== 'string') throw new Error(`The workbench needs a browser asset URL for ${id}.`);
  return source;
}

class StageBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error('Workbench preview failed:', error); }
  render() {
    return this.state.error ? <p className="stage-error" role="alert">{this.state.error.message} Change the selection or reload to retry.</p>
      : this.props.children;
  }
}

function Picker<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void;
}) {
  return <label className="picker"><span>{label}</span>
    <select value={value} onChange={event => {
      const option = options.find(([key]) => key === event.currentTarget.value);
      if (option) onChange(option[0]);
    }}>{options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select>
  </label>;
}

const fightersList = FIGHTERS.map(({ id, name }) => [id, name] as const);
const combatActions = PREVIEW_ACTIONS.map(id => [id, STAGE_ACTION_LABELS[id]] as const);
const fixtures = [['actions', 'Manual clips'], ...ANIMATION_PREVIEWS.map((preset, i) => [String(i), preset.label] as const)] as const;
const chestFamilies = CHEST_FAMILIES.map(id => [id, CHESTS[id].name] as const);
const discoverKinds = (['brawler', 'duplicate', 'power'] as const).map(kind => [kind, CHEST_REVEALS[kind]] as const);

function ArtParts({ fighterId, onPreview }: { fighterId: FighterId; onPreview: () => void }) {
  if (fighterId === 'shadow') return <NightbladeParts source={sourceUrl(fighterId)} onPreview={onPreview} />;
  if (fighterId !== 'arcane') return <RosterPlanSheet key={fighterId} fighterId={fighterId} source={sourceUrl(fighterId)} onPreview={onPreview} />;
  return <section className="art-board" aria-label="Character artwork and animation parts">
    <figure className="source-sheet">
      <img src={SHEET} alt="Astral Sage animation sheet: six head expressions, three forearms, coat panels and the star" />
      <figcaption>Original Sage source sheet
        <a href={SHEET} target="_blank" rel="noreferrer">Open full size</a>
      </figcaption>
    </figure>
    <div className="art-notes">
      <h2>Runtime parts</h2>
      <p>These are the actual cropped atlas parts. Neck socket: ({SAGE_HEAD_SOCKET.x}, {SAGE_HEAD_SOCKET.y}).</p>
      <div className="part-grid">
        {Object.entries(SAGE_PARTS).map(([name, { rect }]) => {
          const scale = Math.min(86 / rect.width, 72 / rect.height);
          return <figure className="part" key={name}>
            <div className="part-picture">
              <span role="img" aria-label={`${name} atlas sprite`} style={{
                width: rect.width * scale, height: rect.height * scale,
                backgroundImage: `url("${sageAtlasSource}")`,
                backgroundSize: `${1536 * scale}px ${1536 * scale}px`,
                backgroundPosition: `${-rect.x * scale}px ${-rect.y * scale}px`,
              }} />
            </div>
            <figcaption>{name}</figcaption>
          </figure>;
        })}
      </div>
      <button onClick={onPreview}>Inspect assembled motion</button>
    </div>
  </section>;
}

function Transport({ bindReadout, bindSlider, playing, seek, toggle, start, step, speed, setSpeed, loop, setLoop,
  duration, markers, reduced, allowLoop }: Omit<ReturnType<typeof usePlayhead>, 'elapsed' | 'readTime'> & {
  duration: number; markers: Marker[]; reduced: boolean; allowLoop: boolean;
}) {
  return <section className="transport" aria-label="Animation playback">
    {markers.length ? <div className="markers" aria-label="Timeline markers">
      {markers.map(({ at, label }) => <button key={`${at}-${label}`} title={`${label} at ${Math.round(at)} ms`}
        disabled={reduced} onClick={() => seek(at)}>{label}<small>{Math.round(at)} ms</small></button>)}
    </div> : null}
    <div className="scrubber">
      <output ref={bindReadout} aria-label="Current time" aria-live="off">0.000 s</output>
      <input ref={bindSlider} aria-label="Timeline position" type="range" min={0} max={duration} step={1} defaultValue={0}
        disabled={reduced} onChange={event => seek(event.currentTarget.valueAsNumber)} />
      <span>{(duration / 1000).toFixed(3)} s</span>
    </div>
    <div className="transport-controls">
      <button className="play" disabled={reduced} onClick={toggle}>{playing ? 'Pause' : 'Play'}</button>
      <button disabled={reduced} onClick={() => start()}>Replay</button>
      <button disabled={reduced} onClick={() => step(-1)} aria-label="Previous frame" title="Previous frame (1/60 s)">−1f</button>
      <button disabled={reduced} onClick={() => step(1)} aria-label="Next frame" title="Next frame (1/60 s)">+1f</button>
      <Picker label="Speed" value={String(speed)} options={['0.25', '0.5', '1', '1.5', '2'].map(value => [value, `${value}×`] as const)}
        onChange={value => setSpeed(Number(value))} />
      <label className="check"><input type="checkbox" checked={loop} disabled={!allowLoop}
        onChange={event => setLoop(event.currentTarget.checked)} /> Loop</label>
    </div>
  </section>;
}

// Share a specific fight in the local workbench without touching a match or a save.
const query = new URLSearchParams(location.search);
const initialFighter = FIGHTERS.find(fighter => fighter.id === query.get('fighter'))?.id ?? 'arcane';
const leftMove = PREVIEW_ACTIONS.find(move => move === query.get('move'));
const rightMove = PREVIEW_ACTIONS.find(move => move === query.get('reply'));

export function App() {
  const [mode, setMode] = useState<Mode>(leftMove || rightMove ? 'combat' : 'home');
  const [fighterId, setFighter] = useState<FighterId>(initialFighter);
  const [rival, setRival] = useState<FighterId>(initialFighter === 'shadow' ? 'titan' : 'shadow');
  const [side, setSide] = useState<Side>('player');
  const [homeClip, setHomeClip] = useState<SageClip>('idle');
  const [nightbladeClip, setNightbladeClip] = useState(NIGHTBLADE_REST);
  const nightbladeSelection = useRef(NIGHTBLADE_REST);
  const [nightbladeLayers, setNightbladeLayers] = useState<NightbladeLayer[]>([...NIGHTBLADE_LAYERS]);
  const [rigClip, setRigClip] = useState(RIG_REST);
  const rigSelection = useRef(RIG_REST);
  const [actions, setActions] = useState<Record<Side, PreviewAction>>({
    player: leftMove ?? 'idle', opponent: rightMove ?? 'idle',
  });
  const [fixture, setFixture] = useState('actions');
  const [result, setResult] = useState<'victory' | 'defeat'>('victory');
  const [family, setFamily] = useState<ChestFamily>('field');
  const [kind, setKind] = useState<DiscoveryKind>('brawler');
  const [layers, setLayers] = useState<SageLayer[]>([...SAGE_PAINT_ORDER]);
  const [visual, setVisual] = useState(ambient);
  const [guides, setGuides] = useState(false);
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [size, setSize] = useState({ width: 640, height: 440 });
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width), height = Math.floor(entry.contentRect.height);
      if (width > 0 && height > 0) setSize(current => current.width === width && current.height === height ? current : { width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [mode]);

  const fighter = getFighter(fighterId), sage = fighterId === 'arcane', nightblade = fighterId === 'shadow';
  const rig = isHomeRigFighter(fighterId) ? fighterId : null;
  const view = useMemo(() => {
    const sample = ANIMATION_PREVIEWS[fixture === 'actions' ? 0 : Number(fixture)].view;
    const left = side === 'player' ? fighterId : rival;
    const right = side === 'player' ? rival : fighterId;
    return { ...sample,
      player: { ...sample.player, fighterId: left, name: getFighter(left).name },
      opponent: { ...sample.opponent, fighterId: right, name: getFighter(right).name },
    };
  }, [fighterId, rival, side, fixture]);
  const battle = useMemo(() => fixture === 'actions'
    ? actionPresentation({ player: view.player.fighterId, opponent: view.opponent.fighterId }, actions, 0)
    : battlePresentation(view), [actions, fixture, view]);
  const duration = mode === 'home' ? sage ? SAGE_DURATION[homeClip] : nightblade ? NIGHTBLADE_DURATIONS[nightbladeClip.clip]
    : rig ? homeRigDuration(rig, rigClip.clip) : AMBIENT_PERIOD_MS
    : mode === 'combat' ? battle.endMs || 3000
      : mode === 'result' ? result === 'victory' ? 820 : 520 : mode === 'chest' ? CHEST_PRESENTATION_MS : 0;
  const allowLoop = !(mode === 'home' && ((nightblade && (nightbladeClip.clip === 'focus' || nightbladeClip.clip === 'recover'))
    || (rig && (rigClip.clip === 'focus' || rigClip.clip === 'recover'))));
  const { elapsed, readTime, ...playback } = usePlayhead(duration, reduced, allowLoop);
  const inspection = useMemo(() => ({ ...visual, clock: { elapsed, idle: elapsed } }), [elapsed, visual]);
  const label = mode === 'home' ? sage ? HOME_CLIPS[homeClip] : nightblade ? NIGHTBLADE_CLIPS[nightbladeClip.clip]
    : rig ? rigClip.clip === 'signature' ? HOME_RIG_SPECS[rig].signature : RIG_CLIPS[rigClip.clip] : 'Living idle'
    : mode === 'combat' ? fixture === 'actions' ? 'Manual clips' : ANIMATION_PREVIEWS[Number(fixture)].label
      : mode === 'result' ? `${result === 'victory' ? 'Victory' : 'Defeat'} tableau` : mode === 'chest' ? 'Containment Break'
        : sage || nightblade ? 'Animation parts' : 'Home performance plan';
  const markers: Marker[] = mode === 'combat' ? [
    ...battle.cues.flatMap(cue => [{ at: cue.delayMs, label: `${STAGE_ACTION_LABELS[cue.move]} starts` },
      { at: cue.contactMs, label: cue.blocked ? 'Shield impact' : cue.finishing ? 'KO contact' : `${STAGE_ACTION_LABELS[cue.move]} lands` }]),
    ...Object.entries(battle.defeats).flatMap(([actor, start]) => {
      const name = actor === 'player' ? 'Left' : 'Right';
      return [{ at: start + KO_HOLD_MS, label: `${name} fracture` }, { at: start + KO_BODY_END_MS, label: `${name} gone` },
        { at: start + KO_END_MS, label: `${name} settle` }];
    }),
  ] : mode === 'chest' ? [{ at: 1100, label: 'Pressure hold' }, { at: 1500, label: 'Rupture' }, { at: 2400, label: 'Reward emerges' }]
    : mode === 'home' && sage && homeClip === 'signature'
      ? [{ at: 650, label: 'Pinch' }, { at: 1350, label: 'Release' }, { at: 1850, label: 'Eye contact' }]
      : mode === 'home' && nightblade && nightbladeClip.clip === 'signature' ? NIGHTBLADE_MARKERS
        : mode === 'home' && rig && rigClip.clip === 'signature' ? rigMarkers(rig) : [];

  const selectNightblade = (clip: NightbladeClip, from = NIGHTBLADE_DURATIONS.focus) => {
    const selection = { clip, from };
    nightbladeSelection.current = selection;
    setNightbladeClip(selection);
  };
  const selectRig = (clip: HomeRigClip, from = 0) => {
    const selection = { clip, from };
    rigSelection.current = selection;
    setRigClip(selection);
  };
  const chooseMode = (next: Mode) => {
    if (next !== mode) { setMode(next); selectNightblade('idle'); selectRig('idle'); playback.seek(0); }
  };
  const changeFighter = (next: FighterId) => {
    setFighter(next); setHomeClip('idle'); selectNightblade('idle'); selectRig('idle'); playback.seek(0);
  };
  const interactRig = (input: HomeRigInput) => {
    if (!rig) return false;
    const next = homeRigInput(rig, rigSelection.current.clip, rigSelection.current.clip === 'focus' ? readTime() : 0, input);
    if (!next || reduced) return false;
    selectRig(next.clip, next.from);
    if (next.play) playback.start(next.offset);
    else playback.seek(next.offset);
    return true;
  };
  const interact: HomeInteraction = (clip, offset = 0) => { setHomeClip(clip); playback.start(offset); };
  const interactNightblade = (input: NightbladeInput) => {
    const next = nightbladeInput(nightbladeSelection.current.clip, readTime(), input);
    if (!next || reduced) return false;
    selectNightblade(next.clip, next.from);
    if (next.play) playback.start(next.offset);
    else playback.seek(next.offset);
    return true;
  };
  const displayModes: Mode[] = ['home', 'combat', 'result', 'chest', 'art'];
  return <main className="workbench" style={{ '--actor': COMBAT_ROSTER[fighterId].accent } as CSSProperties}>
    <header className="masthead">
      <div className="brand-group"><img src="/assets/images/brand/brain-brawlers-color.png" alt="Brain Brawlers" />
        <div><p className="eyebrow">The Relay / Animation lab</p><h1>Motion Workbench</h1></div></div>
      <div className="environment"><span className="status-dot" />Standalone · No game saves</div>
    </header>
    <div className="layout">
      <aside className="roster" aria-label="Brawler roster">
        <h2>Roster <span>06</span></h2>
        <div className="roster-list">
          {FIGHTERS.map((entry, index) => <button key={entry.id} className="roster-card"
            style={{ '--swatch': COMBAT_ROSTER[entry.id].accent } as CSSProperties}
            aria-pressed={fighterId === entry.id} onClick={() => changeFighter(entry.id)}>
            <span className="thumb"><img src={sourceUrl(entry.id)} alt="" /></span>
            <span className="roster-text"><small>{`0${index + 1}`}</small><strong>{entry.name}</strong></span>
          </button>)}
        </div>
      </aside>
      <section className="station" aria-label="Animation workbench">
        <nav className="modes" aria-label="Preview panels">{displayModes.map(key =>
          <button key={key} aria-pressed={mode === key} onClick={() => chooseMode(key)}>{modes[key]}</button>)}</nav>
        <div className="station-title">
          <div><p className="eyebrow">{fighter.name} / {fighter.role}</p><h2>{label}</h2></div>
          <span className="format">{mode === 'art' ? (sage ? '13 ATLAS PARTS' : nightblade
            ? `${Object.keys(NIGHTBLADE_ART.parts).length} ATLAS PARTS` : 'POSE BLOCKOUTS') : `${size.width} × ${size.height}`}</span>
        </div>
        {mode === 'art' ? <ArtParts fighterId={fighterId} onPreview={() => chooseMode('home')} />
          : <><div className={`stage ${mode === 'home' ? 'home-stage' : ''}`} ref={stage} data-testid="workbench-stage">
            {mode === 'home' && visual.backdrop ? <img className="scene-backdrop" src="/assets/images/arenas/relay-fight-stage.jpg" alt="" /> : null}
            <StageBoundary key={`${mode}:${fighterId}:${rival}:${family}:${kind}`}>
              {mode === 'home' ? nightblade ? <NightbladeStage {...size} clip={nightbladeClip.clip} recoveryFrom={nightbladeClip.from}
                elapsed={elapsed} reduced={reduced} ambience={visual.ambience} effects={visual.effects}
                layers={nightbladeLayers} onInput={interactNightblade} />
                : rig ? <HomeRigStage key={rig} fighter={rig} {...size} clip={rigClip.clip} recoveryFrom={rigClip.from}
                  elapsed={elapsed} reduced={reduced} ambience={visual.ambience} effects={visual.effects} onInput={interactRig} />
                : <HomeStage key={fighterId} {...size} fighterId={fighterId} clip={homeClip} elapsed={elapsed}
                reduced={reduced} ambience={visual.ambience} effects={visual.effects} layers={layers}
                interact={interact} inspect={() => chooseMode('art')} />
                : mode === 'combat' ? <BattleScene view={view} fill motionEnabled={!reduced}
                    presentation={fixture === 'actions' ? battle : undefined} inspection={inspection} />
                  : mode === 'result' ? <ResultStage elapsed={elapsed} reduced={reduced} fighterId={fighterId} rival={rival} won={result === 'victory'} />
                    : <DiscoveryStage {...size} elapsed={elapsed} reduced={reduced} fighterId={fighterId} family={family} kind={kind} />}
            </StageBoundary>
            {guides ? <div className="guides" aria-hidden="true" /> : null}
            {mode !== 'combat' ? <span className="stage-tag">{playback.playing ? 'PLAYING' : reduced ? 'REDUCED MOTION' : 'INSPECT'} / {modes[mode].toUpperCase()}</span> : null}
          </div>
          <Transport {...playback} duration={duration} markers={markers} reduced={reduced} allowLoop={allowLoop} /></>}
      </section>
      <aside className="controls" aria-label="Scene controls">
        <h2>Director controls</h2>
        {mode === 'home' ? <div className="control-group">
          <h3>{sage || nightblade || rig ? 'Authored clips' : 'Home motion'}</h3>
          {sage ? <div className="clip-list">{(Object.keys(HOME_CLIPS) as SageClip[]).map(clip =>
            <button key={clip} aria-pressed={homeClip === clip} disabled={reduced} onClick={() => interact(clip)}>
              {HOME_CLIPS[clip]} <small>{SAGE_DURATION[clip]} ms</small>
            </button>)}</div> : nightblade ? <div className="clip-list">{(Object.keys(NIGHTBLADE_CLIPS) as NightbladeClip[]).map(clip =>
              <button key={clip} aria-pressed={nightbladeClip.clip === clip} disabled={reduced} onClick={() => {
                selectNightblade(clip); playback.start();
              }}>{NIGHTBLADE_CLIPS[clip]} <small>{NIGHTBLADE_DURATIONS[clip]} ms</small></button>)}</div>
            : rig ? <div className="clip-list">{(Object.keys(RIG_CLIPS) as HomeRigClip[]).map(clip =>
              <button key={clip} aria-pressed={rigClip.clip === clip} disabled={reduced} onClick={() => {
                selectRig(clip, HOME_RIG_SPECS[rig].prepare); playback.start();
              }}>{clip === 'signature' ? HOME_RIG_SPECS[rig].signature : RIG_CLIPS[clip]} <small>{homeRigDuration(rig, clip)} ms</small></button>)}</div>
            : <p>This is the current mesh idle. Open Art & Parts for the planned clips and component states.</p>}
          {rig ? <p>Tap the body to acknowledge. Tap the {HOME_RIG_SPECS[rig].prop} for {HOME_RIG_SPECS[rig].signature}, or hold until it settles and release; release early or outside to cancel. Parts are cut from the original painting.</p> : null}
          {sage ? <p>Tap the body to acknowledge. Tap the star for the signature, or hold and release to try the prop interaction.</p> : null}
          {nightblade ? <p>Tap her body to acknowledge, or tap the bracer for the wrist check. Hold until the wrist settles, then release to continue; release early or outside to cancel.</p> : null}
        </div> : null}
        {mode === 'combat' ? <div className="control-group">
          <Picker label="Scenario" value={fixture} options={fixtures} onChange={value => { setFixture(value); playback.start(); }} />
          <Picker label="Rival" value={rival} options={fightersList} onChange={value => { setRival(value); playback.seek(0); }} />
          <Picker<Side> label="Selected fighter on" value={side} options={[['player', 'Left'], ['opponent', 'Right']]}
            onChange={value => { setSide(value); playback.seek(0); }} />
          {fixture === 'actions' ? <>
            <Picker label="Left action" value={actions.player} options={combatActions}
              onChange={value => { setActions(current => ({ ...current, player: value })); playback.start(); }} />
            <Picker label="Right action" value={actions.opponent} options={combatActions}
              onChange={value => { setActions(current => ({ ...current, opponent: value })); playback.start(); }} />
          </> : <p>Runs the same staged cues as combat using a synthetic published resolution.</p>}
        </div> : null}
        {mode === 'result' ? <div className="control-group">
          <Picker label="Tableau" value={result} options={[['victory', 'Victory'], ['defeat', 'Defeat']]}
            onChange={value => { setResult(value); playback.start(); }} />
          <p>Selected Brawler is the featured portrait. XP and stats are preview data.</p>
        </div> : null}
        {mode === 'chest' ? <div className="control-group">
          <Picker label="Chest" value={family} options={chestFamilies} onChange={value => { setFamily(value); playback.seek(0); }} />
          <Picker<DiscoveryKind> label="Discovery" value={kind} options={discoverKinds} onChange={value => { setKind(value); playback.seek(0); }} />
          <button className="play" onClick={() => playback.start()} disabled={reduced}>Open chest preview</button>
          <p>Reuses the full-stage cinematic. No loot is rolled or granted.</p>
        </div> : null}
        {mode !== 'art' ? <div className="control-group">
          <h3>Inspection</h3>
          {mode === 'home' || mode === 'combat' ? (Object.keys(visual) as (keyof typeof visual)[])
            .filter(key => key !== 'lettering' || mode === 'combat').map(key =>
              <label className="check" key={key}><input type="checkbox" checked={visual[key]}
                onChange={event => setVisual(current => ({ ...current, [key]: event.target.checked }))} /> {layerLabels[key]}</label>) : null}
          <label className="check"><input type="checkbox" checked={guides} onChange={event => setGuides(event.currentTarget.checked)} /> Stage grid</label>
          <label className="check"><input type="checkbox" checked={reduced} onChange={event => {
            if (mode === 'home' && nightblade) { selectNightblade('idle'); playback.seek(0); }
            else if (mode === 'home' && rig) { selectRig('idle'); playback.seek(0); }
            else playback.seek(event.currentTarget.checked ? duration : 0);
            setReduced(event.currentTarget.checked);
          }} /> Reduced motion</label>
        </div> : null}
        {mode === 'home' && sage && !reduced ? <div className="control-group">
          <h3>Paint layers</h3>
          <div className="layer-list">{SAGE_PAINT_ORDER.map(layer => <label className="check" key={layer}>
            <input type="checkbox" checked={layers.includes(layer)} onChange={event => {
              const checked = event.currentTarget.checked;
              setLayers(current => checked ? [...current, layer] : current.filter(value => value !== layer));
            }} /> {layer === 'arm' ? 'Hand / arm' : layer}
          </label>)}</div>
        </div> : null}
        {mode === 'home' && nightblade && !reduced ? <div className="control-group">
          <h3>Paint layers</h3>
          <div className="layer-list">{NIGHTBLADE_LAYERS.map(layer => <label className="check" key={layer}>
            <input type="checkbox" checked={nightbladeLayers.includes(layer)} onChange={event => {
              const checked = event.currentTarget.checked;
              setNightbladeLayers(current => NIGHTBLADE_LAYERS.filter(id => id === layer ? checked : current.includes(id)));
            }} /> {NIGHTBLADE_LAYER_LABELS[layer]}
          </label>)}</div>
        </div> : null}
        {mode !== 'art' ? <button className="outline" onClick={() => chooseMode('art')}>Open Art & Parts</button>
          : nightblade ? <div className="control-group"><h3>Review the painted kit</h3>
            <p>The plate and keyed crop use the same registered shape. Open Movement plan for the original pose studies and timing notes.</p>
          </div> : !sage ? <div className="control-group"><h3>Review the blockout</h3>
            <p>Pick a beat to see which drawing each part uses. Then select a component and compare its alternate drawings without changing the beat.</p>
            <p>Paint and register the final kit before hooking it into Arena. Use Sage&apos;s original sheet and runtime atlas as the production reference.</p>
          </div> : null}
      </aside>
    </div>
    <footer>Live shared renderers. Synthetic fixtures. Edit the game animation source, then refresh this page.</footer>
  </main>;
}
