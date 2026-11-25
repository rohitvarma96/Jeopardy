import { useId } from 'react';
import type { ClothState, HandShape, HeadState, PlannedFighter, PropState } from './roster-plans';

export type PartDrawingSpec =
  | { part: 'hand'; state: HandShape }
  | { part: 'head'; state: HeadState }
  | { part: 'prop'; state: PropState }
  | { part: 'cloth'; state: ClothState };

export const CHROMA_GREEN = '#00FF00';

const look = {
  shadow: { skin: '#c48c75', shade: '#855448', hair: '#262b38', streak: '#69718a', fabric: '#80273d', edge: '#ff6481' },
  sylva: { skin: '#ab7655', shade: '#634a3b', hair: '#352c29', streak: '#866247', fabric: '#515c36', edge: '#c9e87d' },
  titan: { skin: '#80543c', shade: '#573a31', hair: '#202229', streak: '#5d5152', fabric: '#c9c4b7', edge: '#ffcd78' },
  ember: { skin: '#c99172', shade: '#8f4d3f', hair: '#7d3026', streak: '#db7344', fabric: '#a9472d', edge: '#ffc27d' },
  frost: { skin: '#c7abad', shade: '#876e7e', hair: '#313b4d', streak: '#c2cddc', fabric: '#667d97', edge: '#a3efff' },
};

const gloves: Record<PlannedFighter, string> = { shadow: '#343c4b', sylva: '#514f39', titan: '#6c6b6a', ember: '#584342', frost: '#465b73' };
const hands: Record<HandShape, readonly [outline: string, folds: string, contact?: readonly [number, number]]> = {
  rest: ['M18 63 51 62 72 57 88 59 110 69Q124 78 120 83Q115 88 104 82L91 76 110 92Q113 99 106 101L85 88 101 102Q100 108 93 106L72 92 81 103Q77 109 68 103L48 88 18 89Z', 'M52 65Q65 68 88 75 M56 77L70 89'],
  roll: ['M18 63 49 61 68 46 87 42 103 49Q111 55 106 60L88 56 78 62 110 62 128 71Q134 76 127 82L103 75 84 76 111 90Q118 95 109 99L82 87 71 86 88 96Q89 103 82 104L58 92 18 89Z', 'M51 63Q62 58 76 64 M71 78L85 80'],
  flat: ['M18 64 54 63 74 54 88 45 105 45Q113 50 106 55L92 60 133 55Q141 58 136 64L102 70 136 67Q144 69 139 76L103 82 129 81Q135 83 131 90L92 96 65 93 52 88 18 89Z', 'M56 68Q77 59 96 68 M68 83L92 83', [104, 71]],
  press: ['M18 63 54 62 68 48 82 36 96 39 106 47Q110 55 103 59L89 51 79 63 92 69 118 66Q131 65 131 73Q130 79 120 81L91 85 74 96 56 92 18 89Z', 'M57 67L74 67Q84 74 81 87 M95 74L116 71', [125, 73]],
  lift: ['M18 64 53 62 72 51 80 39 96 31Q108 29 110 37L95 47 90 59 110 61 125 67Q135 76 126 80L104 74 88 75 106 82Q113 89 105 94L79 85 68 90 52 88 18 89Z', 'M53 65Q64 64 75 74 M78 61L87 55'],
  cradle: ['M18 64 49 63 67 55 81 54 92 42Q100 39 102 47L94 64 108 60 118 44Q125 41 128 48L120 74 105 86 84 92 51 88 18 89Z', 'M58 68Q80 68 96 78 M89 81L112 72', [89, 58]],
  thumb: ['M18 63 52 62 65 51 76 39 95 38 111 50Q117 55 111 62Q108 65 100 61L89 55 79 63 105 68 121 59Q132 55 135 64L124 81 103 92 73 94 51 89 18 89Z', 'M57 67L77 69Q91 75 87 87 M107 55L113 57', [110, 59]],
  grip: ['M18 63 52 61 68 51 91 48 107 53 119 63 121 73 114 82 107 85 102 95 85 98 62 91 49 89 18 89Z', 'M61 65Q78 51 100 60L109 68 M76 68Q92 62 115 75 M75 80Q96 74 105 89', [94, 72]],
  loaded: ['M18 63 49 61 59 52 82 42 103 42 118 51 126 64 124 77 114 83 111 93 94 99 72 98 54 91 18 89Z', 'M57 66Q78 51 100 52L120 63 M73 67L93 62 119 73 M77 80L96 73 112 86 M84 93L101 85', [94, 72]],
  brace: ['M18 65 50 65 58 51 70 36 84 32Q94 36 87 43L76 51 73 62 115 44Q128 40 127 49L102 63 132 55Q141 58 135 66L107 76 131 71Q139 75 135 81L107 90 77 98 51 89 18 89Z', 'M56 68Q78 69 88 80 M92 75L113 71', [92, 75]],
  cup: ['M18 63 49 62 66 51 78 38 89 38Q96 42 90 49L86 59 103 61 116 53 124 38Q131 32 135 39L130 63 116 81 88 94 56 88 18 89Z', 'M57 65Q74 68 87 78L111 70 M78 58L88 64', [99, 57]],
  open: ['M18 63 51 62 66 49 67 34 73 24Q82 26 80 35L79 48 106 31Q114 27 117 34L101 51 126 40Q135 36 139 43L112 64 137 60Q145 63 140 71L110 82 89 94 55 90 18 89Z', 'M54 67Q81 53 105 64 M64 82L86 80', [98, 57]],
  receive: ['M18 63 52 62 68 56 77 37Q81 29 88 33L86 54 98 54 111 38Q119 31 125 36L119 59 106 73 92 86 67 93 49 89 18 89Z', 'M54 68Q76 67 90 75 M85 58L99 60', [94, 57]],
  compress: ['M18 64 48 63 62 54 69 36 87 28 101 30Q109 36 100 41L86 43 81 56 103 60 114 45 121 29Q125 23 134 28L130 51 117 73 104 84 74 93 48 89 18 89Z', 'M55 70Q70 61 82 67L101 68 M105 62L117 50', [98, 52]],
  point: ['M18 64 55 64 69 55 103 47 130 42Q141 43 140 51L109 62 91 68 104 74Q114 79 107 86L97 87 96 95 81 99 61 93 48 89 18 89Z', 'M58 68L77 76 100 77 M74 86L95 88', [138, 49]],
  trace: ['M18 63 50 62 67 52 80 46 101 49 109 38 112 25Q120 20 126 25L123 45 116 59 97 69 110 79Q115 87 108 92L88 98 65 95 49 89 18 89Z', 'M54 65Q73 64 86 74L105 82 M73 86L94 89', [118, 26]],
  guard: ['M18 63 50 62 63 49 84 43 107 46 117 54 121 68 117 80 110 82 105 93 85 98 61 92 51 89 18 89Z', 'M57 64L74 59 97 63 114 70 M65 77L88 71 110 80 M69 87L92 85'],
};

const headOutline: Record<PlannedFighter, string> = {
  shadow: 'M48 53 44 33 58 13 78 10 98 20 106 40 93 25 76 32 61 59 60 40 46 62Z',
  sylva: 'M49 53Q38 37 54 22Q59 7 79 12Q103 12 108 36L96 28 76 32 57 47 53 62Z M49 38Q23 37 28 67L38 89Q44 69 57 57Z',
  titan: 'M49 50 45 36 56 19 79 15 97 20 105 38 92 31 76 29 60 33 55 53Z',
  ember: 'M50 59 39 42 43 27 62 24 63 12 82 9 88 19 102 18 111 33 101 39 106 49 95 44 92 30 76 40 60 40 62 57 55 65Z',
  frost: 'M47 49 41 32 58 15 79 12 91 20 108 24 105 40 98 48 96 32 79 35 65 29 55 51Z',
};

function Anchor({ x, y, cross = false }: { x: number; y: number; cross?: boolean }) {
  return cross
    ? <g stroke="#eedf80" strokeWidth="1.2" fill="none"><circle cx={x} cy={y} r="4" /><path d={`M${x - 7} ${y}h14M${x} ${y - 7}v14`} /></g>
    : <circle cx={x} cy={y} r="2.8" fill="#f3efe2" stroke="#121722" strokeWidth="1" />;
}

function HandDrawing({ fighter, shape, guides }: { fighter: PlannedFighter; shape: HandShape; guides: boolean }) {
  const { fabric, shade, skin, edge } = look[fighter], [outline, folds, contact] = hands[shape];
  const fingertips = useId();
  return <g strokeLinecap="round" strokeLinejoin="round">
    <path d="M8 58 45 61 55 68 51 88 39 95 8 100Z" fill={fabric} stroke="#141b28" strokeWidth="2" />
    <path d={outline} fill={gloves[fighter]} stroke="#0c111a" strokeWidth="2.4" />
    {fighter === 'titan' || fighter === 'frost' ? <path d="M46 65 61 61 72 68 76 84 56 87 46 83Z" fill={fabric} opacity=".65" />
      : <>
        <clipPath id={fingertips}><rect x="88" y="0" width="64" height="118" /></clipPath>
        <path d={outline} fill={skin} clipPath={`url(#${fingertips})`} />
      </>}
    <path d={folds} stroke={fighter === 'titan' || fighter === 'frost' ? '#a7abb6' : shade} fill="none" strokeWidth="2" />
    <path d="M28 61L33 91 M35 62L40 90" stroke={edge} opacity=".88" strokeWidth="1.4" />
    {guides ? <Anchor x={26} y={76} cross /> : null}
    {guides && contact ? <Anchor x={contact[0]} y={contact[1]} /> : null}
  </g>;
}

function HeadDrawing({ fighter, state, guides }: { fighter: PlannedFighter; state: HeadState; guides: boolean }) {
  const ink = look[fighter];
  const low = state === 'device' || state === 'track', blink = state === 'blink', meet = state === 'player', ready = state === 'ready';
  const jaw = low ? 'M53 39 68 22 96 28 106 47 102 57 109 68 96 77 89 92 72 86 60 74 49 64Z'
    : ready ? 'M48 37 61 24 88 22 103 35 105 55 101 62 109 70 95 77 84 87 67 79 55 68 47 55Z'
      : 'M48 37 61 23 89 21 103 35 102 50 109 60 101 66 96 79 81 88 60 75 51 63 45 54Z';
  return <g strokeLinejoin="round" strokeLinecap="round">
    <path d="M58 65 81 70 88 101 59 102 54 91Z" fill={ink.shade} stroke="#121722" strokeWidth="2" />
    <path d={jaw} fill={ink.skin} stroke="#161923" strokeWidth="2" />
    <path d={low ? 'M57 48 78 59 88 87 72 86 59 75Z' : 'M52 43 74 55 83 84 63 76 54 65Z'} fill={ink.shade} opacity=".75" />
    <path d={headOutline[fighter]} fill={ink.hair} stroke="#181d2a" strokeWidth="2" />
    <path d={fighter === 'frost' ? 'M51 32 64 18 83 17 92 25 78 23 63 27 55 39Z'
      : 'M51 31 67 17 84 16 95 25 76 21 64 27 56 39Z'} fill={ink.streak} />
    {fighter === 'titan' ? <path d="M66 66 81 75 97 72 96 79 81 90 65 79Z" fill={ink.hair} /> : null}
    <path d={low ? 'M71 53 84 59M90 61 100 62' : meet ? 'M65 43 79 39M86 43 98 43' : 'M67 45 80 45M87 46 98 49'} stroke={ink.hair} strokeWidth="2" />
    <path d={low ? 'M73 59 84 64M92 65 100 67' : blink ? 'M68 55 76 56 81 54M87 55 94 57 99 56' : 'M68 51 81 52M87 52 99 54'}
      stroke={blink ? ink.shade : '#e2dcd5'} strokeWidth="1.5" />
    {!blink ? <path d={state === 'track' ? 'M77 61h1m15 5h1' : low ? 'M83 63h1m15 4h1'
      : meet ? 'M71 52h1m17 1h1' : 'M78 52h1m16 2h1'} stroke={ink.hair} strokeWidth="2.5" /> : null}
    <path d={low ? 'M86 75 96 77' : meet && fighter === 'ember' ? 'M83 72 90 74 98 70' : 'M84 74 96 73'} stroke={ink.shade} strokeWidth="2" fill="none" />
    {guides && !blink ? <path d={low ? 'M103 70l21 15' : meet ? 'M101 55h25' : 'M103 54l25 4'}
      stroke={ink.edge} strokeDasharray="3 4" opacity=".7" fill="none" /> : null}
    {guides ? <Anchor x={71} y={97} cross /> : null}
  </g>;
}

function PropDrawing({ fighter, state, guides }: { fighter: PlannedFighter; state: PropState; guides: boolean }) {
  const { edge, fabric } = look[fighter], active = state === 'active', prepared = state === 'focus';
  if (fighter === 'ember') {
    const x = state === 'caught' ? 112 : state === 'active' || state === 'clear' ? 80 : 49;
    return <g fill="none" stroke={edge} strokeWidth="1.6">
      {guides ? <path d="M35 78Q78 23 120 75" opacity=".65" strokeDasharray="4 4" /> : null}
      <circle cx={x} cy={active || state === 'clear' ? 44 : 65} r={prepared || state === 'caught' || state === 'ready' ? 10 : 16} fill="#5d361b" />
      <path d={`M${x - 8} ${active || state === 'clear' ? 44 : 65}h16`} stroke="#ffe7aa" />
      {guides ? <><Anchor x={49} y={79} cross /><Anchor x={112} y={79} cross /></> : null}
    </g>;
  }
  if (fighter === 'titan') return <g transform={`rotate(${active ? -14 : prepared ? -7 : state === 'ready' ? -18 : state === 'clear' ? -3 : 0} 58 51)`}>
    <path d="M54 42 64 36 81 37 91 48 91 70 80 78 66 75 59 67 59 55 48 55 48 45Z"
      fill="#34323a" stroke="#0c111a" strokeWidth="3" />
    <path d="M70 21 106 26 119 40 115 82 98 95 66 89 56 76 57 38Z"
      fill="#343740" stroke={fabric} strokeWidth="2.6" />
    <path d="M73 30 103 34 110 43 107 76 94 85 72 80 65 72 66 43Z" fill="#21252e" stroke={edge} strokeWidth={active ? 2.4 : 1} />
    <path d="M88 43v31" stroke={edge} strokeWidth={active ? 3.4 : 1.8} />
    {guides ? <><Anchor x={56} y={51} cross /><Anchor x={94} y={26} /></> : null}
  </g>;
  const fold = state === 'clear' || state === 'ready';
  return <g fill="none" strokeLinejoin="round" transform={`rotate(${prepared ? -9 : state === 'ready' ? 8 : 0} 80 79)`}>
    <path d="M14 77 54 73 75 80 65 99 14 98Z" fill="#293242" stroke={fabric} strokeWidth="2" />
    {fighter === 'shadow' ? <>
      <path d="M45 82 55 48 69 28 83 26 96 47 84 82 71 91Z" fill="#2d3040" stroke={fabric} strokeWidth="2.4" />
      <path d={fold ? 'M57 80Q83 74 86 44Q95 73 72 86Z' : 'M58 79Q90 60 80 35Q103 54 79 81L66 87Z'}
        fill={active ? edge : fabric} stroke={edge} strokeWidth={active ? 2 : 1} />
      {guides ? <><Anchor x={66} y={87} cross /><Anchor x={83} y={55} /></> : null}
    </> : <>
      <path d="M51 79 55 58 75 50 101 57 106 78 85 89 59 88Z" fill={fabric} stroke="#181f2c" strokeWidth="2.5" />
      <path d="M62 73 66 62 78 57 96 63 97 73 80 82Z" fill="#1c292c" stroke={edge} strokeWidth="1.6" />
      {fighter === 'sylva' ? <path d={active ? 'M80 63V21m0 25q-22 2-24-15 18 1 24 12m0-4q3-16 22-15-4 13-22 17m0-12q-11-3-11-13 10 2 11 13' : fold ? 'M80 63v-7' : 'M80 63V39q-12 0-12-10 11 3 12 13m0 5q7-10 15-9-4 8-15 11'}
        stroke={edge} strokeWidth="1.8" /> : <path d={active ? 'M56 55V23H106V43H88V32H68V47H98M80 59V44' : fold ? 'M80 60V53H91' : 'M60 53V29H102V43H82V52'}
          stroke={edge} strokeWidth="1.6" />}
      {guides ? <><Anchor x={80} y={79} cross /><Anchor x={80} y={61} /></> : null}
    </>}
  </g>;
}

function ClothDrawing({ fighter, state, guides }: { fighter: PlannedFighter; state: ClothState; guides: boolean }) {
  const { fabric, shade, edge, hair, streak } = look[fighter];
  const drag = state === 'drag', follow = state === 'follow';
  const shape = fighter === 'shadow'
    ? drag ? 'M24 26Q68 13 95 28L142 35 122 59 87 47 56 49Z'
      : follow ? 'M24 26Q69 21 96 51L132 74 107 88 73 64 55 53Z' : 'M24 26Q56 15 83 37L133 49 122 76 86 55 55 50Z'
    : fighter === 'sylva'
      ? drag ? 'M24 26Q63 16 92 27L125 49 106 56 83 42 53 41 37 53Z'
        : follow ? 'M24 26Q60 18 81 52L96 83 74 92 67 68 38 52Z' : 'M24 26Q62 19 81 37L98 72 75 81 65 53 35 50Z'
      : drag ? 'M24 26 61 22 77 51 127 85 99 99 61 81 39 60Z'
        : follow ? 'M24 26 61 22 67 63 89 108 61 105 41 79Z' : 'M24 26 61 22 67 64 78 99 53 109 36 78Z';
  return <g strokeLinejoin="round">
    <path d={shape} fill={fighter === 'sylva' ? hair : fabric} stroke="#121722" strokeWidth="2" />
    <path d={fighter === 'shadow' || fighter === 'sylva' ? `M33 30Q65 25 ${drag ? 104 : 83} ${drag ? 38 : 53}`
      : `M36 30 54 58 ${drag ? 93 : 55} 90`}
    fill="none" stroke={fighter === 'sylva' ? streak : shade} strokeWidth="3" opacity=".8" />
    <path d="M24 26L45 24" stroke={edge} strokeWidth="2" />
    {guides ? <Anchor x={29} y={27} cross /> : null}
  </g>;
}

export function PartStateDrawing({ fighter, drawing, guides }: { fighter: PlannedFighter; drawing: PartDrawingSpec; guides: boolean }) {
  return <svg viewBox="0 0 152 118" className="part-study" aria-hidden="true" focusable="false">
    {guides ? <path d="M8 104h136M16 73h120M16 42h120M28 12v100M76 12v100M124 12v100"
      stroke="#354054" strokeWidth=".65" strokeDasharray="2 5" fill="none" />
      : <rect data-key-backing="true" width="152" height="118" fill={CHROMA_GREEN} />}
    {drawing.part === 'hand' ? <HandDrawing fighter={fighter} shape={drawing.state} guides={guides} />
      : drawing.part === 'head' ? <HeadDrawing fighter={fighter} state={drawing.state} guides={guides} />
        : drawing.part === 'prop' ? <PropDrawing fighter={fighter} state={drawing.state} guides={guides} />
          : <ClothDrawing fighter={fighter} state={drawing.state} guides={guides} />}
  </svg>;
}
