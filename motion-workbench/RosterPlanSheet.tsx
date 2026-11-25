import { useRef, useState } from 'react';
import { getFighter } from '../src/data/fighters';
import { CHROMA_GREEN, PartStateDrawing, type PartDrawingSpec } from './PartStateDrawing';
import {
  HOME_BEATS, PARTS, ROSTER_PLANS, poseAtBeat, type ClothState, type HandState, type HeadState,
  type PlannedFighter, type PropState,
} from './roster-plans';

type PartId = typeof PARTS[number];
type ClipId = typeof HOME_BEATS[number];
type Option = { key: string; label: string; drawing: PartDrawingSpec };
const HEAD_STATES: HeadState[] = ['rest', 'blink', 'device', 'player', 'track', 'ready'];
const HAND_STATES: HandState[] = ['rest', 'prepare', 'contact', 'release', 'ready'];
const PROP_STATES: PropState[] = ['rest', 'focus', 'active', 'caught', 'clear', 'ready'];
const CLOTH_STATES: ClothState[] = ['rest', 'drag', 'follow'];

function optionsFor(parts: (typeof ROSTER_PLANS)[PlannedFighter]['parts'], part: PartId): Option[] {
  if (part === 'hand' || part === 'support') return HAND_STATES.map(key => {
    const [label, state] = parts[part].states[key];
    return { key, label, drawing: { part: 'hand', state } };
  });
  if (part === 'head') return HEAD_STATES.map(key =>
    ({ key, label: parts.head.states[key], drawing: { part, state: key } }));
  if (part === 'cloth') return CLOTH_STATES.map(key =>
    ({ key, label: parts.cloth.states[key], drawing: { part, state: key } }));
  return PROP_STATES.flatMap(key => {
    const label = parts.prop.states[key];
    return label === undefined ? [] : [{ key, label, drawing: { part: 'prop', state: key } }];
  });
}

export function RosterPlanSheet({ fighterId, source, onPreview }: {
  fighterId: PlannedFighter; source: string; onPreview: () => void;
}) {
  const plan = ROSTER_PLANS[fighterId], name = getFighter(fighterId).name;
  const [clipId, setClip] = useState<ClipId>('signature');
  const [index, setIndex] = useState(0);
  const [partId, setPart] = useState<PartId>('hand');
  const [override, setOverride] = useState<string | null>(null);
  const [guides, setGuides] = useState(false);
  const [exportError, setExportError] = useState('');
  const strip = useRef<HTMLDivElement>(null);
  const clip = plan.clips[clipId], beat = clip.beats[index], pose = poseAtBeat(clip, index);
  const parts = PARTS.map(id => {
    const options = optionsFor(plan.parts, id);
    const keyed = options.find(option => option.key === pose[id]);
    if (!keyed) throw new Error(`Missing planned ${name} ${id} state ${pose[id]}.`);
    return { id, options, keyed, ...plan.parts[id] };
  });
  const part = parts.find(entry => entry.id === partId);
  if (!part) throw new Error(`Unknown planned ${name} part ${partId}.`);
  const choice = override ? part.options.find(option => option.key === override) : part.keyed;
  if (!choice) throw new Error(`Unknown ${name} ${partId} study ${override}.`);

  function downloadPlate() {
    const selected = strip.current?.querySelector<SVGSVGElement>('button[aria-pressed=true] svg');
    if (!selected?.querySelector('[data-key-backing]')) {
      setExportError('The green-screen plate is not ready. Switch to Green screen and select a drawing.');
      return;
    }
    setExportError('');
    const svg = selected.cloneNode(true) as SVGSVGElement;
    svg.setAttribute('width', '608');
    svg.setAttribute('height', '472');
    svg.removeAttribute('class');
    const link = document.createElement('a');
    link.href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
    link.download = `${fighterId}-${partId}-${selected.parentElement?.dataset.state}-study.svg`;
    link.click();
  }

  return <section className="roster-plan" aria-label={`${name} home performance plan`}>
    <div className="plan-brief">
      <figure className="plan-reference">
        <img src={source} alt={`${name} original painted character`} />
        <figcaption><a href={source} target="_blank" rel="noreferrer">Source painting</a></figcaption>
      </figure>
      <div>
        <p className="eyebrow">Preproduction / pose studies</p>
        <h2>{plan.signature}</h2>
        <p>{plan.direction}</p>
        <p className="plan-caption">Separate green-screen blockouts, not final painted sprites. The live idle is unchanged.</p>
      </div>
    </div>
    <div className="plan-clips" role="group" aria-label="Planned home clips">
      {HOME_BEATS.map(id => <button key={id} aria-pressed={clipId === id}
        onClick={() => { setClip(id); setIndex(0); setOverride(null); }}>
        {id === 'signature' ? 'Signature' : plan.clips[id].label}
      </button>)}
    </div>
    <div className="plan-score">
      <div className="plan-line">
        <h3>{clip.label}</h3>
        <p className="eyebrow">{clip.trigger} / {clip.beats.at(-1)?.ms} ms</p>
      </div>
      <div className="plan-beats" role="group" aria-label="Key beats">
        {clip.beats.map((key, i) => <button key={key.ms} aria-pressed={i === index}
          onClick={() => { setIndex(i); setOverride(null); }}>
          <small>{key.ms} ms</small>{key.label}
        </button>)}
      </div>
      <p className="beat-direction" data-testid="beat-direction">{beat.direction}</p>
    </div>
    <div className="plan-parts">
      <div className="plan-line"><h3>Independent components</h3>
        <div className="plan-clips" role="group" aria-label="Drawing background">
          <button aria-pressed={!guides} onClick={() => { setGuides(false); setExportError(''); }}>Green screen</button>
          <button aria-pressed={guides} onClick={() => { setGuides(true); setExportError(''); }}>Joint guides</button>
        </div>
      </div>
      <div className="part-select" role="group" aria-label="Planned components">
        {parts.map(({ id, title, keyed }) => <button key={id} aria-pressed={id === partId}
          onClick={() => { setPart(id); setOverride(null); }}>
          <strong>{title}</strong><small>{keyed.label}</small>
        </button>)}
      </div>
      <div className="plan-line">
        <h4>{part.title}: {choice.label}</h4>
        {override ? <button className="back-to-key" onClick={() => setOverride(null)}>Back to keyed state</button>
          : <p className="eyebrow">Keyed at {beat.ms} ms</p>}
      </div>
      <div ref={strip} className="state-strip" role="group" aria-label={`${part.title} drawings`}>
        {part.options.map(option => <button key={option.key} data-state={option.key} aria-pressed={choice.key === option.key}
          onClick={() => setOverride(option.key === part.keyed.key ? null : option.key)}>
          <PartStateDrawing fighter={fighterId} drawing={option.drawing} guides={guides} />
          <span>{option.label}</span>
        </button>)}
      </div>
      <p className="plan-caption">{part.joint}</p>
      <div className="plan-line">
        <p className="eyebrow">{guides ? 'Crosshair: pivot / dot: contact' : `Unkeyed source / ${CHROMA_GREEN}`}</p>
        {!guides ? <button className="back-to-key" onClick={downloadPlate}>Download selected study SVG</button> : null}
      </div>
      {exportError ? <p role="alert" className="plan-caption">{exportError}</p> : null}
    </div>
    <dl className="plan-gates">
      <div><dt>Hold / cancel</dt><dd>{plan.interruption}</dd></div>
      <div><dt>Paint & rig gate</dt><dd>{plan.artGate}</dd></div>
    </dl>
    <button onClick={onPreview}>Compare current home idle</button>
  </section>;
}
