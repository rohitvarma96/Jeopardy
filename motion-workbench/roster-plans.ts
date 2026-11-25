import type { FighterId } from '../src/game/types/fighter';

export type PlannedFighter = Exclude<FighterId, 'arcane'>;
export const PARTS = ['head', 'hand', 'support', 'prop', 'cloth'] as const;
export const HOME_BEATS = ['arrival', 'idle', 'acknowledge', 'signature', 'ready'] as const;
type PartId = typeof PARTS[number];
type ClipId = typeof HOME_BEATS[number];
export type HandShape = 'rest' | 'roll' | 'flat' | 'press' | 'lift' | 'cradle' | 'thumb' | 'grip' | 'loaded' | 'brace' | 'cup' | 'open' | 'receive' | 'compress' | 'point' | 'trace' | 'guard';
export type HandState = 'rest' | 'prepare' | 'contact' | 'release' | 'ready';
export type HeadState = 'rest' | 'blink' | 'device' | 'player' | 'track' | 'ready';
type BasicPropState = 'rest' | 'focus' | 'active' | 'clear' | 'ready';
export type PropState = BasicPropState | 'caught';
export type ClothState = 'rest' | 'drag' | 'follow';
type Pose = { head: HeadState; hand: HandState; support: HandState; prop: PropState; cloth: ClothState };
type Part<S> = { title: string; joint: string; states: S };
type Hand = Part<Record<HandState, readonly [label: string, shape: HandShape]>>;
type PropStates = Record<BasicPropState, string> & { caught?: string };
type Beat = { ms: number; label: string; direction: string; keys: Partial<Pose> };
type Clip = { label: string; trigger: string; beats: Beat[] };
type Plan = {
  signature: string;
  direction: string;
  interruption: string;
  artGate: string;
  parts: {
    head: Part<Record<HeadState, string>>;
    hand: Hand;
    support: Hand;
    prop: Part<PropStates>;
    cloth: Part<Record<ClothState, string>>;
  };
  clips: Record<ClipId, Clip>;
};

const part = <S,>(title: string, joint: string, states: S): Part<S> => ({ title, joint, states });
const head = (joint: string, device: string, player: string, track: string, ready: string) =>
  part('Head & eyes', joint, { rest: 'Neutral', blink: 'Full blink', device, player, track, ready });
const hand = (title: string, joint: string, states: Hand['states']): Hand => part(title, joint, states);
const cloth = (title: string, joint: string, drag: string, follow: string) =>
  part(title, joint, { rest: 'Rest folds', drag, follow });
const prop = (title: string, joint: string, states: PropStates) => part(title, joint, states);
const cue = (ms: number, label: string, direction: string, keys: Partial<Pose> = {}): Beat => ({ ms, label, direction, keys });
const clip = (label: string, trigger: string, ...beats: Beat[]): Clip => ({ label, trigger, beats });
const REST: Pose = { head: 'rest', hand: 'rest', support: 'rest', prop: 'rest', cloth: 'rest' };
const park = (ms: number, direction: string) => cue(ms, 'Park', direction, REST);

export function poseAtBeat(clip: Clip, index: number): Pose {
  return Object.assign({ ...REST }, ...clip.beats.slice(0, index + 1).map(beat => beat.keys));
}

export const ROSTER_PLANS: Record<PlannedFighter, Plan> = {
  shadow: {
    signature: 'Catch the Edge',
    direction: 'Stillness, then a precise wrist check. Her eyes stop first; the red scarf takes the longest to settle.',
    interruption: 'Hold on the rolled-wrist study before contact. Cancel by lowering that wrist and letting the checking hand peel off; do not play the catchlight.',
    artGate: 'Paint the scarf collar and tail separately. Back of neck stays covered when she looks down and when the tail crosses behind her shoulder.',
    parts: {
      head: head('Skin neckline mounts beneath the fixed scarf wrap. Pin the hairline and both sides of the nape through every drawing.',
        'Inspect the bracer', 'Side-eye acknowledgement', 'Track wrist return', 'Look past the camera'),
      hand: hand('Bracer-side hand', 'Wrist pivot at the cuff. Crescent housing rides the forearm; fingers never pull it away from the straps.', {
        rest: ['Loose fingers', 'rest'], prepare: ['Wrist rolling in', 'roll'], contact: ['Wrist presented', 'flat'],
        release: ['Fingers soften', 'lift'], ready: ['Quiet guard', 'guard'],
      }),
      support: hand('Checking hand', 'Draw the reaching forearm separately. The thumb pad sits on top of the existing housing; retain skin under the cuff.', {
        rest: ['Low at hip', 'rest'], prepare: ['Thumb approaches', 'roll'], contact: ['Thumb seats on housing', 'press'],
        release: ['Thumb peels away', 'lift'], ready: ['Close at side', 'guard'],
      }),
      prop: prop('Crescent bracer', 'Strap anchors stay fixed on the sleeve. Shade the shell separately from its elective catchlight.', {
        rest: 'Outer edge dark', focus: 'Inner shell visible', active: 'Edge catches light', clear: 'Reflection clears', ready: 'Closed profile',
      }),
      cloth: cloth('Crimson scarf tail', 'Root behind the fixed scarf wrap. Paint the jacket beneath the moving tail.', 'Tail lags turn', 'Tail falls past shoulder'),
    },
    clips: {
      arrival: clip('Arrival', 'On equip / first entry',
        cue(0, 'Already watching', 'Set the forearm near the body. No footstep.', { head: 'ready', hand: 'prepare', cloth: 'drag' }),
        cue(320, 'Eyes first', 'Eyes meet the player before the wrist lowers.', { head: 'player', hand: 'release', cloth: 'follow' }),
        park(950, 'Shoulders stop; scarf tip is last.')),
      idle: clip('Quiet idle', 'While undisturbed',
        cue(0, 'Still', 'Keep the long silhouette and both boots still.'),
        cue(2900, 'One blink', 'Minimal breath; no head bounce.', { head: 'blink' }),
        cue(3000, 'Open', 'Eyes return level.', { head: 'rest' }),
        park(7200, 'Scarf is quiet at the loop seam.')),
      acknowledge: clip('Acknowledgement', 'Tap upper body',
        cue(0, 'Register', 'Start in the compatible resting pose.'),
        cue(85, 'Side-eye', 'Eyes move first, then just enough chin to read.', { head: 'player' }),
        park(540, 'No sway or prop effect.')),
      signature: clip('Catch the Edge', 'Tap bracer / release from prepared hold',
        cue(0, 'Notice', 'Start quiet. Bracer stays on the arm.'),
        cue(150, 'Eyes down', 'She checks the crescent before the wrist moves.', { head: 'device' }),
        cue(430, 'Roll / hold', 'Roll the wrist inward. Free thumb approaches; scarf lags.', { hand: 'prepare', support: 'prepare', prop: 'focus', cloth: 'drag' }),
        cue(770, 'Seat the thumb', 'Thumb touches the housing. Catch one hard edge reflection.', { hand: 'contact', support: 'contact', prop: 'active' }),
        cue(1150, 'Peel off', 'Thumb clears before the wrist reverses. Tail follows.', { head: 'track', hand: 'release', support: 'release', prop: 'clear', cloth: 'follow' }),
        cue(1500, 'Look back', 'Eyes meet the player without an exaggerated smile.', { head: 'player' }),
        park(1980, 'Land in the exact neutral socket positions.')),
      ready: clip('Ready', 'Valid Duel, never delays navigation',
        cue(0, 'Hear the call', 'Keep both heels down.'),
        cue(220, 'Fold in', 'Bring the checking hand in; look past the player.', { head: 'ready', hand: 'ready', support: 'ready', prop: 'ready', cloth: 'drag' }),
        cue(630, 'Alert hold', 'Stop the hands; scarf follows the shoulders.', { cloth: 'follow' })),
    },
  },
  sylva: {
    signature: 'Field Read',
    direction: 'Curiosity through a lifted brow and small forward lean. The scanner is handled like familiar field equipment.',
    interruption: 'Hold with the scanner raised and the thumb poised over its bezel. On cancel, withdraw the thumb and lower the scanner with the palm still supporting it.',
    artGate: 'Match the real palm-held scanner and ponytail. Leaf projection, scanner housing, front thumb and back fingers need independent occlusion.',
    parts: {
      head: head('Jaw and skin root tuck behind the jacket collar. The ponytail root follows the skull, not the coat.',
        'Study lower display', 'Curious brow up', 'Follow the leaf tip', 'Survey ahead'),
      hand: hand('Scanner hand', 'Carry the housing on a palm saddle. Thumb keys over the bezel; visible fingers behind the base must not slide.', {
        rest: ['Cradle under scanner', 'cradle'], prepare: ['Tilt for reading', 'roll'], contact: ['Thumb on bezel', 'thumb'],
        release: ['Thumb lifts', 'lift'], ready: ['Scanner tucked in', 'grip'],
      }),
      support: hand('Free hand', 'Root at glove cuff. It counterbalances on her belt line, not on the scanner.', {
        rest: ['Loose by hip', 'rest'], prepare: ['Open against hip', 'open'], contact: ['Settle against belt', 'flat'],
        release: ['Ease off belt', 'lift'], ready: ['Close at hip', 'guard'],
      }),
      prop: prop('Botanical scanner', 'Housing anchored to palm; leaf plane anchored to emitter, never the actor origin.', {
        rest: 'Compact leaf idle', focus: 'Emitter aligned', active: 'Full leaf readout', clear: 'Leaf folds into emitter', ready: 'Transport profile',
      }),
      cloth: cloth('Ponytail', 'Paint the hem as its own waist-rooted sprite. The collar does not follow the ponytail or the hem.',
        'Hair trails lean', 'Late hair / hem settle'),
    },
    clips: {
      arrival: clip('Arrival', 'On equip / first entry',
        cue(0, 'Reading', 'Keep scanner supported while eyes are down.', { head: 'device', hand: 'prepare', prop: 'focus' }),
        cue(400, 'Reorient', 'Lift the brow and head; shoulders follow.', { head: 'player', hand: 'release', prop: 'clear', cloth: 'drag' }),
        park(1120, 'Ponytail and jacket settle at different times.')),
      idle: clip('Quiet idle', 'While undisturbed',
        cue(0, 'Weight on the far hip', 'Relax the near knee but keep boots locked.'),
        cue(2500, 'Read the display', 'Eyes dip; scanner grip stays still.', { head: 'device' }),
        cue(2800, 'Blink', 'Brow relaxes through a brief blink.', { head: 'blink' }),
        cue(2910, 'Open', 'Eyes reopen under the same brow; scanner stays put.', { head: 'device' }),
        cue(3400, 'Level gaze', 'Return to the room without turning the whole torso.', { head: 'rest' }),
        park(6900, 'Return to the same gaze and hip position.')),
      acknowledge: clip('Acknowledgement', 'Tap upper body',
        cue(0, 'Register', 'Keep the scanner balanced.'),
        cue(90, 'Curious glance', 'One eyebrow up and a slight chin check.', { head: 'player' }),
        park(590, 'Do not lower the device as a reaction to every tap.')),
      signature: clip('Field Read', 'Tap scanner / release from prepared hold',
        cue(0, 'Notice', 'Keep one settled hip and a supported palm.'),
        cue(140, 'Look down', 'Follow the display before raising it.', { head: 'device' }),
        cue(440, 'Tilt / hold', 'Tilt the housing with the palm. Free hand counterbalances; hair trails.', { hand: 'prepare', support: 'prepare', prop: 'focus', cloth: 'drag' }),
        cue(780, 'Read', 'Thumb seats at the bezel. Eyes follow the leaf as it unfurls.', { head: 'track', hand: 'contact', support: 'contact', prop: 'active' }),
        cue(1460, 'Share the read', 'Look up from the leaf for one curious glance.', { head: 'player' }),
        cue(1770, 'Fold away', 'Lift the thumb; leaf folds to its emitter. Hair catches up.', { hand: 'release', support: 'release', prop: 'clear', cloth: 'follow' }),
        park(2280, 'Park the scanner without shifting the support foot.')),
      ready: clip('Ready', 'Valid Duel, never delays navigation',
        cue(0, 'Listen', 'Keep the weight over the planted foot.'),
        cue(300, 'Survey', 'Tuck the scanner toward the chest and look ahead.', { head: 'ready', hand: 'ready', support: 'ready', prop: 'ready', cloth: 'drag' }),
        cue(720, 'Settle', 'Hair follows after the torso stops.', { cloth: 'follow' })),
    },
  },
  titan: {
    signature: 'Seat the Weight',
    direction: 'Make the shield feel heavy. Elbow and load-bearing shoulder carry the lift; fingers compress around a real handle.',
    interruption: 'Hold at the first loaded pose with both hands supporting the shield. Cancel by taking the same load down, then peeling the free hand off.',
    artGate: 'Draw handle, shielding plate and foreground knuckles separately. Compare the shield and weight-bearing boot with FX off; neither may float.',
    parts: {
      head: head('Skin and beard sit behind the near coat collar. Neck root follows the weighted shoulder, not the shield.',
        'Check handle', 'Small confirming nod', 'Track shield angle', 'Steady forward intent'),
      hand: hand('Load-bearing grip', 'Match the handle cylinder in every drawing. Duplicate rear palm and foreground knuckle masks, not the entire hand.', {
        rest: ['Hanging wrap', 'grip'], prepare: ['Grip tightens', 'loaded'], contact: ['Weight-bearing wrap', 'loaded'],
        release: ['Knuckles relax in place', 'grip'], ready: ['Elbow set / grip locked', 'loaded'],
      }),
      support: hand('Bracing hand', 'The palm meets the upper housing, not its bright edge. Thumb stays forward and visible until peel-off.', {
        rest: ['Off the shield', 'rest'], prepare: ['Palm approaches housing', 'open'], contact: ['Palm braces the shell', 'brace'],
        release: ['Palm peels off', 'lift'], ready: ['Palm ready beneath rim', 'cradle'],
      }),
      prop: prop('Energy shield', 'Hard-parent the handle to the loaded palm. Rotate around the handle; pin the shell mass through the support contact.', {
        rest: 'Low hang', focus: 'Load taken at handle', active: 'Seated angle', clear: 'Weighted lowering', ready: 'Held close',
      }),
      cloth: cloth('Ivory coat panel', 'Pivot under the belt and repaint the trouser underlap. The panel clears the shield on its downstroke.',
        'Heavy lag on lift', 'Panel drops after lowering'),
    },
    clips: {
      arrival: clip('Arrival', 'On equip / first entry',
        cue(0, 'Carrying weight', 'Load-bearing hand is already on the low handle.', { head: 'device', prop: 'focus', hand: 'prepare' }),
        cue(460, 'Stack shoulders', 'Straighten over the planted foot; lift eyes last.', { head: 'player', prop: 'clear', hand: 'release', cloth: 'follow' }),
        park(1320, 'The heavy coat finishes after the shoulder.')),
      idle: clip('Quiet idle', 'While undisturbed',
        cue(0, 'Loaded neutral', 'Shield stays in the grip. Boots do not drift.'),
        cue(3400, 'Exhale', 'Tiny shoulder set and one blink, no shield bob.', { head: 'blink' }),
        cue(3520, 'Refocus', 'Eyes steady again.', { head: 'rest' }),
        park(7800, 'Keep the handle on the same grip axis.')),
      acknowledge: clip('Acknowledgement', 'Tap upper body',
        cue(0, 'Register', 'Silhouette and hand stay weighted.'),
        cue(130, 'Confirm', 'One calm downward nod. No guard flourish.', { head: 'player' }),
        park(670, 'Finish with shield still low.')),
      signature: clip('Seat the Weight', 'Tap shield / release from prepared hold',
        cue(0, 'Check the carry', 'Both boots planted; base weight over the loaded hip.'),
        cue(240, 'Find the seat', 'Eyes down as the free palm approaches the housing.', { head: 'device', support: 'prepare' }),
        cue(610, 'Take load / hold', 'Tighten grip and set palm against shield before lifting.', { hand: 'prepare', support: 'contact', prop: 'focus' }),
        cue(1040, 'Seat the angle', 'Lead at the elbow with a small shoulder lift. Shield and hand move together; coat lags.', { hand: 'contact', head: 'track', prop: 'active', cloth: 'drag' }),
        cue(1570, 'Confirm', 'Hold the weight. Give the player a small nod.', { head: 'player' }),
        cue(1970, 'Lower', 'Lower the loaded elbow before the bracing palm comes off.', { hand: 'release', prop: 'clear', cloth: 'follow' }),
        cue(2250, 'Peel off', 'Free palm lifts only once the low grip is stable.', { support: 'release' }),
        park(2600, 'Return to the original support-foot and low shield pose.')),
      ready: clip('Ready', 'Valid Duel, never delays navigation',
        cue(0, 'Receive', 'Heels fixed; gather through the shoulder.'),
        cue(360, 'Carry ready', 'Seat the shield nearer the torso without a block/parry.', { head: 'ready', hand: 'ready', support: 'ready', prop: 'ready', cloth: 'drag' }),
        cue(790, 'Hold weight', 'Coat reaches rest late; shield does not rebound.', { cloth: 'follow' })),
    },
  },
  ember: {
    signature: 'Pass the Pulse',
    direction: 'A confident two-hand transfer: quick release, visible catch, then a controlled squeeze. Let her reaction sell it, not a bigger flame.',
    interruption: 'Hold before the first transfer. Before release, park in the source palm; after a catch, recover with the receiving palm first. Never snap the pulse between hands.',
    artGate: 'Repaint the arm beneath her jacket and draw both palms. The orb has exactly one owner: raised palm, free trajectory, or receiving palm.',
    parts: {
      head: head('Preserve the asymmetrical hair and adult features. Keep jacket collar fixed with the nape overlapping underneath.',
        'Check source palm', 'Knowing half-smile', 'Follow the catch arc', 'Eyes on the arena'),
      hand: hand('Source hand', 'Use a wrist root plus palm-center anchor. Fingers frame the pulse; do not bake a second orb onto the hand.', {
        rest: ['Cup under pulse', 'cup'], prepare: ['Cup winds inward', 'cradle'], contact: ['Fingers send pulse', 'open'],
        release: ['Palm available for return', 'receive'], ready: ['Tucked open palm', 'cup'],
      }),
      support: hand('Receiving hand', 'New left forearm is drawn out of the hip pose. Keep its own palm-center anchor, not a mirror of the source art.', {
        rest: ['Hand at hip', 'rest'], prepare: ['Palm opens', 'receive'], contact: ['Palm catches / compresses', 'compress'],
        release: ['Fingertips release after catch', 'open'], ready: ['Hand set at belt', 'guard'],
      }),
      prop: prop('Amber pulse', 'Match world position and tangent at each handoff. Switch the front-finger mask to the catching palm only on contact.', {
        rest: 'Source palm owns pulse', focus: 'Source palm, compressed', active: 'Free arc to receiver', caught: 'Receiving palm owns pulse',
        clear: 'Free arc back to source', ready: 'Small pulse in source palm',
      }),
      cloth: cloth('Orange jacket tail', 'Use a waist-rooted panel with painted trousers behind it; small drag after the hip reacts.',
        'Tail drags on transfer', 'Warm lining follows the return'),
    },
    clips: {
      arrival: clip('Arrival', 'On equip / first entry',
        cue(0, 'Pocketed energy', 'Hold the pulse close, shoulder relaxed.', { head: 'device', hand: 'prepare', prop: 'focus' }),
        cue(330, 'Show the palm', 'Open the hand toward the viewer after eye contact.', { head: 'player', hand: 'contact', prop: 'rest', cloth: 'drag' }),
        park(970, 'Return to the loose hip and original cup.')),
      idle: clip('Quiet idle', 'While undisturbed',
        cue(0, 'Relaxed cup', 'Pulse anchored in the palm; keep her asymmetry.'),
        cue(2750, 'Fingers check', 'Only the grip changes; keep the pulse anchored.', { hand: 'prepare', head: 'blink' }),
        cue(2890, 'Exhale', 'Open the eyes and relax the hand.', { hand: 'rest', head: 'rest' }),
        park(6600, 'Do not loop the signature pass as idle.')),
      acknowledge: clip('Acknowledgement', 'Tap upper body',
        cue(0, 'Register', 'No pulse jump.'),
        cue(75, 'Half-smile', 'Eyes up with a faint smile and one wrist accent.', { head: 'player', hand: 'prepare' }),
        park(530, 'Smile and wrist finish independently.')),
      signature: clip('Pass the Pulse', 'Tap pulse / release from prepared hold',
        cue(0, 'Set the line', 'Keep shoulders balanced over planted feet.'),
        cue(170, 'Check the cup', 'Gaze drops toward the source hand.', { head: 'device' }),
        cue(470, 'Two palms / hold', 'Source cup tightens. Receiving hand opens first; pulse has not left the source.', { hand: 'prepare', support: 'prepare', prop: 'focus' }),
        cue(820, 'Send', 'Fingers spread. One free-space pulse leaves the source and eyes lead the arc.', { head: 'track', hand: 'contact', prop: 'active', cloth: 'drag' }),
        cue(1090, 'Catch and compress', 'At contact transfer ownership to the receiving palm and close its fingers around the small pulse.', { hand: 'release', support: 'contact', prop: 'caught' }),
        cue(1600, 'Return pass', 'Receiver opens; source cup is ready before the return arc. Do not duplicate the pulse.', { support: 'release', prop: 'clear', cloth: 'follow' }),
        cue(1940, 'Back in hand', 'Reattach at contact on the return. Eyes meet the player a beat after the catch.', { prop: 'rest', hand: 'rest', head: 'player' }),
        park(2520, 'Bring the free hand to the hip with a late cloth settle.')),
      ready: clip('Ready', 'Valid Duel, never delays navigation',
        cue(0, 'Receive', 'Keep one pulse, still on the source palm.'),
        cue(260, 'Contain', 'Draw the palm in and settle the other hand against the belt.', { hand: 'ready', support: 'ready', head: 'ready', prop: 'ready', cloth: 'drag' }),
        cue(690, 'Ready hold', 'Jacket finishes without a foot shuffle.', { cloth: 'follow' })),
    },
  },
  frost: {
    signature: 'Index Sweep',
    direction: 'Exact and analytical. A fingertip marks two crisp planes on the existing wrist display; stillness between turns makes it read.',
    interruption: 'Hold with the wrist display aligned and pointing finger short of contact. On cancel, retract the finger before lowering the active wrist; collapse the display along its wrist plane.',
    artGate: 'Repaint the pocket opening and missing offhand. Split wrist housing, projected plane and fingertip; do not attach the plane to the pointing hand.',
    parts: {
      head: head('Paint the neck under the high coat collar. Keep the silver hair streak and cheek plane aligned in each view.',
        'Inspect wrist plane', 'Brief measured glance', 'Track the fingertip', 'Level assessing gaze'),
      hand: hand('Display wrist', 'The housing shares two wrist alignment marks. The projection stays registered to the wrist plane.', {
        rest: ['Supported wrist', 'flat'], prepare: ['Wrist squares to view', 'roll'], contact: ['Wrist locks', 'flat'],
        release: ['Lower after retraction', 'lift'], ready: ['Wrist parked close', 'guard'],
      }),
      support: hand('Tracing hand', 'Repaint sleeve and pocket beneath the removed hand. The index tip is a contact anchor independent from the wrist root.', {
        rest: ['Hand at pocket', 'rest'], prepare: ['Index extends', 'point'], contact: ['Index turns the corner', 'trace'],
        release: ['Index retracts', 'lift'], ready: ['Hand clear of display', 'guard'],
      }),
      prop: prop('Wrist hologram', 'Pin the diagram origin to the wrist housing. Key diagram changes only after the index reaches the guide plane.', {
        rest: 'Parked readout', focus: 'Reading plane aligned', active: 'Orthogonal index marks', clear: 'Lines fold to housing', ready: 'Compact wrist readout',
      }),
      cloth: cloth('Blue coat front', 'Root below lapel; repaint the pocket and opposite panel under the leading edge.',
        'Panel drawn by arm', 'Panel settles after wrist'),
    },
    clips: {
      arrival: clip('Arrival', 'On equip / first entry',
        cue(0, 'Already reading', 'Wrist up; hold the gaze on it.', { head: 'device', hand: 'prepare', prop: 'focus' }),
        cue(420, 'Raise the eyes', 'Look level first, then lower the device by a few degrees.', { head: 'player', hand: 'release', prop: 'clear', cloth: 'follow' }),
        park(1110, 'Settle back into the existing coat silhouette.')),
      idle: clip('Quiet idle', 'While undisturbed',
        cue(0, 'Still readout', 'Feet and wrist stay still; let one breath lift the collar interior.'),
        cue(3300, 'Blink', 'Blip the lid drawing, not the screen.', { head: 'blink' }),
        cue(3410, 'Focus', 'Open on the same head pivot.', { head: 'rest' }),
        park(7600, 'Keep both coat panels in place at the join.')),
      acknowledge: clip('Acknowledgement', 'Tap upper body',
        cue(0, 'Register', 'Hold the existing wrist angle.'),
        cue(100, 'Single glance', 'Eyes flick to the player. The chin moves only after the eyes.', { head: 'player' }),
        park(600, 'No extra display behavior in a simple acknowledgement.')),
      signature: clip('Index Sweep', 'Tap wrist display / release from prepared hold',
        cue(0, 'Notice', 'Hold the wrist steady and feet planted.'),
        cue(180, 'Check plane', 'Eyes go to the display before the wrist squares.', { head: 'device' }),
        cue(540, 'Align / hold', 'Index leaves the pocket and pauses short of the plane.', { hand: 'prepare', support: 'prepare', prop: 'focus', cloth: 'drag' }),
        cue(880, 'Mark the corner', 'Fingertip draws one crisp right angle. Eyes track the corner; display wrist remains locked.', { hand: 'contact', support: 'contact', head: 'track', prop: 'active' }),
        cue(1430, 'Break contact', 'Retract index before the projected lines fold into the housing.', { support: 'release', prop: 'clear' }),
        cue(1710, 'Read complete', 'Glance up; lower the wrist. Coat panel settles after the elbow.', { head: 'player', hand: 'release', cloth: 'follow' }),
        park(2310, 'Offhand seats in pocket behind the original front overlap.')),
      ready: clip('Ready', 'Valid Duel, never delays navigation',
        cue(0, 'Receive', 'Chest remains tall and feet still.'),
        cue(300, 'Clear the plane', 'Compact wrist display. Eyes level with the arena; free hand clears the device.', { head: 'ready', hand: 'ready', support: 'ready', prop: 'ready', cloth: 'drag' }),
        cue(710, 'Hold', 'Let the blue panel settle after the wrist.', { cloth: 'follow' })),
    },
  },
};
