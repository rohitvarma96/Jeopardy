import { useState } from 'react';
import { nightbladeAtlasSource, nightbladeRestSource } from '../src/components/world/NightbladePaint';
import { NIGHTBLADE_ART, type NightbladePart } from '../src/components/world/nightblade-performance';
import { RosterPlanSheet } from './RosterPlanSheet';

const slots = {
  head: 'Head / eyes', wrap: 'Scarf wrap', tail: 'Scarf tail', base: 'Torso / legs', shell: 'Bracer shell',
  bracerArm: 'Bracer arm', bracerHand: 'Bracer hand', checkingArm: 'Checking arm', checkingHand: 'Checking hand',
};
const attachments = Object.keys(NIGHTBLADE_ART.parts) as NightbladePart[];

export function NightbladeParts({ source, onPreview }: { source: string; onPreview: () => void }) {
  const [tab, setTab] = useState<'plates' | 'plan'>('plates');
  const [part, setPart] = useState<NightbladePart>('head-neutral');
  const [green, setGreen] = useState(true);
  const [failedSrc, setFailedSrc] = useState('');
  const { rect } = NIGHTBLADE_ART.parts[part];
  const zoom = Math.min(224 / rect.width, 216 / rect.height);
  const plate = `/assets/images/fighters/home/nightblade/plates/${part}.png`;
  return <>
    <div className="modes" role="group" aria-label="Nightblade art views">
      <button aria-pressed={tab === 'plates'} onClick={() => setTab('plates')}>Painted plates</button>
      <button aria-pressed={tab === 'plan'} onClick={() => setTab('plan')}>Movement plan</button>
    </div>
    {tab === 'plan' ? <RosterPlanSheet fighterId="shadow" source={source} onPreview={onPreview} /> :
      <section className="art-board" aria-label="Nightblade painted kit">
        <figure className="source-sheet">
          <img src={nightbladeRestSource} alt="Nightblade assembled from the registered painted parts" />
          <figcaption>Registered rest pose <a href={source} target="_blank" rel="noreferrer">Approved painting</a></figcaption>
        </figure>
        <div className="art-notes">
          <p className="eyebrow">Shared game rig / Nightblade</p>
          <h2>Animation plates</h2>
          <label className="picker"><span>Painted component state</span>
            <select value={part} onChange={event => {
              const selected = attachments.find(id => id === event.currentTarget.value);
              if (selected) setPart(selected);
            }}>
              {Object.entries(slots).map(([id, label]) => <optgroup key={id} label={label}>
                {attachments.filter(value => value === id || value.startsWith(`${id}-`)).map(value =>
                  <option key={value} value={value}>{label} / {value.slice(id.length + 1) || 'fixed'}</option>)}
              </optgroup>)}
            </select>
          </label>
          <div className="plan-clips" role="group" aria-label="Plate background">
            <button aria-pressed={green} onClick={() => setGreen(true)}>Green screen</button>
            <button aria-pressed={!green} onClick={() => setGreen(false)}>Keyed atlas</button>
          </div>
          <div className="nightblade-plate">
            {green ? <img src={plate} alt={`${part} green-screen paint plate`} onError={() => setFailedSrc(plate)} /> :
              <span role="img" aria-label={`${part} keyed atlas crop`} style={{
                width: rect.width * zoom, height: rect.height * zoom, backgroundImage: `url("${nightbladeAtlasSource}")`,
                backgroundSize: `${NIGHTBLADE_ART.width * zoom}px ${NIGHTBLADE_ART.height * zoom}px`,
                backgroundPosition: `${-rect.x * zoom}px ${-rect.y * zoom}px`,
              }} />}
          </div>
          {green && failedSrc === plate ? <p role="alert">The paint plate could not load. Reload the Workbench to retry.</p> : null}
          <p>{NIGHTBLADE_ART.width} × {NIGHTBLADE_ART.height} atlas. Neck pivot: {NIGHTBLADE_ART.joints.neck.x}, {NIGHTBLADE_ART.joints.neck.y} in rig pixels.</p>
          <a href={plate} download>Download selected green-screen PNG</a>
          <button onClick={onPreview}>Inspect assembled motion</button>
        </div>
      </section>}
  </>;
}
