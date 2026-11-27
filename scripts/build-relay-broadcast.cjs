const fs = require('node:fs');
const path = require('node:path');
const CanvasKitInit = require('canvaskit-wasm/bin/full/canvaskit.js');

const output = path.resolve(path.dirname(process.argv[1]), '..', 'assets', 'images', 'relay-broadcast');
const insignia = {
  'first-duel': {
    body: 'M53 16H139L171 44V101L145 139L96 176L47 139L21 101V44Z',
    inset: 'M60 32H132L155 52V95L134 127L96 157L58 127L37 95V52Z',
    mark: 'M42 66L61 49V103L91 128L82 140L46 112ZM150 66L131 49V103L101 128L110 140L146 112ZM96 49L111 82L96 106L81 82Z',
    glint: 'M42 53L59 27H133L153 45M34 75V99L61 135L88 158M96 53L87 82L95 94',
    lights: ['#e7ffe1', '#86edc1', '#277c7f', '#113845'],
  },
  'first-win': {
    body: 'M96 9L159 35L177 96L147 148L96 177L45 148L15 96L33 35Z',
    inset: 'M96 27L146 48L158 93L135 134L96 155L57 134L34 93L46 48Z',
    mark: 'M47 64L73 77L96 46L119 77L145 64L130 111H62ZM69 120H123L116 132H76Z',
    glint: 'M44 46L96 24L144 44M32 92L59 136L86 153M53 69L74 82L96 51L115 81',
    lights: ['#fff8cb', '#ffce67', '#a65335', '#4b283e'],
  },
  'three-combo': {
    body: 'M17 56L64 15H150L178 41L176 113L129 161L70 174L15 143Z',
    inset: 'M34 64L72 32H141L161 49L158 105L121 145L72 155L32 134Z',
    mark: 'M46 63L82 44H141L121 58H91L64 84ZM44 96L83 76H145L124 91H96L62 116ZM46 128L86 108H142L121 124H95L68 144Z',
    glint: 'M25 67L71 25H144L163 41M27 118V139L70 165L117 153M50 64L82 48H122M48 98L86 80H125',
    lights: ['#ffe6ee', '#ff8dab', '#b13578', '#4a2547'],
  },
  collector: {
    body: 'M96 10L160 35L182 90L142 154L96 179L50 154L10 90L32 35Z',
    inset: 'M96 31L147 50L162 90L132 140L96 158L60 140L30 90L45 50Z',
    mark: 'M96 48L113 69L96 92L79 69ZM58 63L74 84L58 104L42 84ZM134 63L150 84L134 104L118 84ZM96 100L114 124L96 146L78 124ZM60 112L71 126L60 139L50 125ZM132 112L142 125L132 139L122 126Z',
    glint: 'M42 43L96 22L151 43M32 77L25 90L59 141L84 154M88 64L96 53L106 65',
    lights: ['#e3faff', '#72d9ff', '#357cca', '#242b69'],
  },
};

CanvasKitInit({}).then(ck => {
  fs.mkdirSync(output, { recursive: true });
  const color = c => ck.parseColorString(c);
  function write(name, width, height, render) {
    const surface = ck.MakeSurface(width, height);
    if (!surface) throw Error(`Unable to create ${name}`);
    const paint = new ck.Paint();
    paint.setAntiAlias(true);
    paint.setStrokeJoin(ck.StrokeJoin.Round);
    try {
      const canvas = surface.getCanvas();
      canvas.clear(ck.TRANSPARENT);
      function vector(d, fill, width = 0) {
        const shape = ck.Path.MakeFromSVGString(d);
        if (!shape) throw Error(`Invalid path in ${name}`);
        try {
          paint.setStyle(width ? ck.PaintStyle.Stroke : ck.PaintStyle.Fill);
          if (width) paint.setStrokeWidth(width);
          if (typeof fill === 'string') paint.setColor(color(fill));
          else { paint.setColor(ck.WHITE); paint.setShader(fill); }
          canvas.drawPath(shape, paint);
          paint.setShader(null);
        } finally { shape.delete(); }
      }
      function gradient(d, from, to, stops, offsets) {
        const shader = ck.Shader.MakeLinearGradient(from, to, stops.map(color), offsets, ck.TileMode.Clamp);
        try { vector(d, shader); } finally { shader.delete(); }
      }
      function texture(count, bottom, alpha) {
        let seed = 43;
        paint.setStyle(ck.PaintStyle.Fill);
        for (let i = 0; i < count; ++i) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          paint.setColor(ck.Color(200, 230, 245, alpha * (i % 5 ? .47 : 1)));
          canvas.drawRect(ck.XYWHRect((seed >>> 16) % width, (seed & 65535) % bottom, i % 4 + 1, 1), paint);
        }
      }
      render({ canvas, vector, gradient, texture });
      surface.flush();
      const image = surface.makeImageSnapshot();
      try {
        const bytes = image.encodeToBytes();
        if (!bytes) throw Error(`Unable to encode ${name}`);
        fs.writeFileSync(path.join(output, `${name}.png`), bytes);
      } finally { image.delete(); }
    } finally { paint.delete(); surface.delete(); }
  }

  write('dossier-foil', 704, 432, ({ vector, gradient, texture }) => {
    gradient('M0 0H704V432H0Z', [600, 0], [175, 400],
      ['#467690', '#243e62', '#111e33', '#07121f'], [0, .34, .68, 1]);
    vector('M357 0H704V432H456L493 377L455 324L523 226L498 187L559 101H394Z', '#5bcce130');
    vector('M443 0L393 81H365L415 0ZM617 432H565L626 340H649L673 302H704V337Z', '#83ccdd45');
    vector('M382 60H581L654 133V297L588 371H402L318 291V138Z', '#a5dcfa4c', 2);
    vector('M422 82H567L627 144V290L572 345H418L350 281V148ZM489 0V420M325 216H704', '#a5dcfa48', 1);
    vector('M417 42H585L670 124V297L584 389H320M409 102H395L381 117V170M613 347H631L657 316V263', '#e9ffd986', 2);
    vector('M0 0H272L250 6H0ZM0 426H333L322 432H0ZM704 0H653L704 36Z', '#abdaea9f');
    for (let row = 0; row < 17; row++) {
      vector(`M${row * 13 + 28} 4V20M${row * 13 + 28} 414V428`, '#7597b678', row % 5 === 0 ? 2 : 1);
    }
    texture(940, 424, .15);
  });

  write('signal-deck', 640, 220, ({ vector, gradient, texture }) => {
    gradient('M0 0H640V220H0Z', [28, 0], [145, 220],
      ['#263951', '#182639', '#101827', '#090f1b'], [0, .3, .67, 1]);
    vector('M0 0H444L403 6H0ZM640 0H543L522 30H640Z', '#91b5cd30');
    vector('M504 0H489L451 37H640M486 0L447 32M640 205H487L471 219H330M0 217H118L124 212H197', '#6faac35e', 1.5);
    vector('M0 1H133L123 4H0ZM634 214H640V220H599L605 216H634Z', '#adc9d9a1');
    vector('M573 17H585L593 10H581ZM591 17H603L611 10H599ZM609 17H621L629 10H617Z', '#b1cee248');
    texture(454, 220, .10);
  });

  write('answer-key', 448, 96, ({ vector, gradient, texture }) => {
    gradient('M0 0H448V96H0Z', [106, 0], [221, 100],
      ['#294158', '#192c40', '#111e2f', '#0b1524'], [0, .34, .75, 1]);
    vector('M0 0H448V6H64L53 17H0ZM448 96H271L284 89H448Z', '#adced833');
    vector('M0 0H136L119 3H0ZM375 92H409L405 96H370ZM436 0H448V17L443 12V5Z', '#9ec5db84');
    vector('M410 63L438 27M415 76L443 40M423 87L448 54', '#83adcb28', 2);
    texture(155, 94, .10);
  });

  write('nightchannel-glass', 704, 224, ({ vector, gradient, texture }) => {
    gradient('M0 0H704V224H0Z', [50, 0], [580, 186], ['#241B36', '#151321', '#0F0F1B', '#0A0A13'], [0, .32, .68, 1]);
    gradient('M0 0H704V23H520L508 35H0Z', [0, 0], [676, 30], ['#6F2E67A6', '#1D23362C', '#46547041'], [0, .52, 1]);
    vector('M0 0H194L180 4H0ZM704 223H546L556 221H704Z', '#B692CF6B');
    vector('M2 223H76L91 214H113M704 5H638L625 16H571M704 13H647L638 23H606', '#A293C05E', 1);
    vector('M650 8H656L660 5H654ZM662 8H668L672 5H666ZM674 8H680L684 5H678Z', '#E388C685');
    texture(325, 224, .035);
  });

  for (const [id, { body, inset, mark, glint, lights }] of Object.entries(insignia)) {
    for (const earned of [false, true]) {
      const ramp = earned ? lights : ['#b2c8dc', '#5a7190', '#33445e', '#142435'];
      write(`${id}${earned ? '-earned' : ''}`, 256, 256, ({ canvas, vector, gradient }) => {
        canvas.scale(256 / 192, 256 / 192);
        vector(body, '#070e1c', 11);
        gradient(body, [39, 23], [134, 168], ramp, [0, .34, .56, 1]);
        vector(inset, '#0b1628', 3);
        gradient(inset, [88, 30], [100, 158], ['#1a283c', '#0b1425', '#172439'], [0, .60, 1]);
        vector('M38 102H154M35 90H157M49 117H147M78 40L125 143M99 35L140 124', '#bac7f227', 1);
        vector(mark, '#050e1a', 5);
        gradient(mark, [61, 43], [111, 143], ramp, [0, .31, .62, 1]);
        vector(glint, ramp[0], earned ? 2.7 : 1.5);
        vector('M68 183H124L119 188H73Z', ramp[1]);
      });
    }
  }
  console.log('Built four Relay broadcast finishes and four distinct career insignia in two states.');
}).catch(error => { console.error(error); process.exitCode = 1; });
