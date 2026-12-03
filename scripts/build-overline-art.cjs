const fs = require('node:fs');
const path = require('node:path');
const CanvasKitInit = require('canvaskit-wasm/bin/full/canvaskit.js');

const output = path.resolve(path.dirname(process.argv[1]), '..', 'assets', 'images', 'arenas');

CanvasKitInit({}).then(ck => {
  function draw(name, width, height, render) {
    const surface = ck.MakeSurface(width, height);
    if (!surface) throw Error(`Unable to make Overline art surface: ${name}`);
    const canvas = surface.getCanvas();
    const paint = new ck.Paint();
    const color = rgb => ck.parseColorString(rgb);
    const colors = values => values.map(color);
    let seed = 1931;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    paint.setAntiAlias(true);
    canvas.clear(ck.TRANSPARENT);
    function setup(fill, stroke) {
      paint.setStyle(stroke ? ck.PaintStyle.Stroke : ck.PaintStyle.Fill);
      if (stroke) paint.setStrokeWidth(stroke);
      paint.setColor(typeof fill === 'string' ? color(fill) : ck.WHITE);
      if (typeof fill !== 'string') paint.setShader(fill);
    }
    function vector(d, fill, stroke = 0) {
      const shape = ck.Path.MakeFromSVGString(d);
      if (!shape) throw Error(`Invalid Overline shape: ${d}`);
      try { setup(fill, stroke); canvas.drawPath(shape, paint); }
      finally { paint.setShader(null); shape.delete(); }
    }
    function rect(x, y, w, h, fill) {
      setup(fill, 0);
      canvas.drawRect(ck.XYWHRect(x, y, w, h), paint);
      paint.setShader(null);
    }
    function circle(x, y, r, fill, stroke = 0) {
      setup(fill, stroke);
      canvas.drawCircle(x, y, r, paint);
      paint.setShader(null);
    }
    function linear(d, from, to, ramp, stops = null) {
      const shader = ck.Shader.MakeLinearGradient(from, to, colors(ramp), stops, ck.TileMode.Clamp);
      try { vector(d, shader); } finally { shader.delete(); }
    }
    function glow(x, y, r, ramp, stops) {
      const shader = ck.Shader.MakeRadialGradient([x, y], r, colors(ramp), stops, ck.TileMode.Clamp);
      try { circle(x, y, r, shader); } finally { shader.delete(); }
    }
    try {
      render({ canvas, vector, rect, circle, linear, glow, random });
      surface.flush();
      const image = surface.makeImageSnapshot();
      try {
        const bytes = image.encodeToBytes();
        if (!bytes) throw Error(`Unable to write ${name}`);
        fs.writeFileSync(path.join(output, `${name}.png`), bytes);
      } finally { image.delete(); }
    } finally { paint.delete(); surface.delete(); }
  }

  draw('overline-city', 960, 1024, ({ vector, rect, circle, linear, glow, random }) => {
    linear('M0 0H960V1024H0Z', [372, 0], [580, 830], ['#0b1428', '#162536', '#263c57', '#0c2032', '#080e1d'], [0, .24, .45, .73, 1]);
    glow(486, 323, 347, ['#f173813d', '#a8638d27', '#4b6a9533', '#10213b00'], [0, .45, .72, 1]);
    glow(243, 466, 390, ['#1dd1da43', '#238cab28', '#14284200'], [0, .50, 1]);
    glow(812, 450, 390, ['#c5619d29', '#7b54712b', '#151b3900'], [0, .63, 1]);
    for (let i = 0; i < 1800; ++i) {
      const x = random() * 960, y = 62 + random() * 460;
      const wave = Math.sin(x * .011 + y * .026) * .5 + Math.cos(x * .006 - y * .037) * .5;
      if (wave > -.09) rect(x, y, 4 + random() * 34, .6 + random() * 1.7, wave > .65 ? '#d9c0c61c' : '#9eb6ca10');
    }
    for (const [level, high, bottom, shade, illumination] of [[0, 210, 646, '#293e53', '#99cfc683'], [1, 240, 778, '#172b42', '#67d6d19b'], [2, 211, 944, '#0f1d31', '#eba7a491']]) {
      for (let x = -36; x < 955;) {
        const w = 17 + Math.floor(random() * 65);
        const y = bottom - high - random() * (134 + level * 17);
        const crown = Math.floor(random() * 38);
        vector(`M${x} ${bottom}V${y + crown}h${w * .13}v${-crown}h${w * .62}v${crown * .55}h${w * .25}V${bottom}Z`, shade);
        rect(x + w * .74, y + crown, 2, bottom - y - crown, '#71a2af64');
        if (crown > 26) {
          vector(`M${x + w * .44} ${y}v-${12 + level * 5}`, '#526d87', 1.6);
          circle(x + w * .44, y - 12 - level * 5, 2.4, level === 1 ? '#82e6dfaa' : '#f79593bb');
        }
        for (let yy = y + crown + 9; yy < bottom - 12; yy += 9 + level * 3) {
          for (let xx = x + 5; xx < x + w - 5; xx += 8 + level * 2) {
            if (random() < .32) rect(xx, yy, 2.6 + level, 1.4 + (random() < .08 ? 3 : 0), random() > .83 ? '#ffe4b2b1' : illumination);
          }
        }
        x += w + 4 + random() * 9;
      }
    }
    vector('M0 617Q196 626 369 615T710 609L960 598M0 623Q200 632 367 621T710 615L960 604', '#97b5c53c', 1.8);
    vector('M0 659L960 619M0 665L960 625', '#0a172735', 6);
    linear('M0 566H960V1024H0Z', [0, 566], [0, 1024], ['#09152800', '#09152955', '#070e1c'], [0, .64, 1]);
    for (let i = 0; i < 4200; i++) rect(random() * 960, random() * 1024, 1 + random() * 2, 1, i % 4 ? '#afcdec0a' : '#00030d45');
  });

  draw('overline-eclipse', 256, 256, ({ vector, circle, glow, linear }) => {
    glow(123, 133, 124, ['#ffe6c114', '#ffb68f7f', '#ed8b7164', '#d46b8e22', '#c476ac00'], [0, .53, .59, .73, 1]);
    circle(130, 126, 73, '#fde5c9ae', 1.2);
    linear('M132 54C173 54 202 86 202 127S168 198 131 198S58 166 58 126S90 54 132 54Z', [120,56], [154,206],
      ['#101b30', '#172237', '#1d3148'], [0,.62,1]);
    vector('M59 122C56 164 93 204 151 195C102 211 61 182 55 147Z', '#fed9aab0');
    vector('M74 160C86 186 112 202 142 201', '#ffe6d094', 1.8);
  });

  draw('overline-platform', 1000, 420, ({ vector, rect, circle, linear, glow, random }) => {
    const deck = 'M149 328H852L999 385V420H0V385Z';
    linear(deck, [280, 329], [320, 420], ['#385767', '#192d3e', '#142538', '#071120'], [0, .45, .66, 1]);
    vector('M149 327H852L1000 384M0 384L149 327M101 347H900M14 381H985M0 398H1000', '#709bb291', 2.2);
    vector('M245 328H755L899 382H101ZM338 329H667L744 382H258Z', '#192d3d8f');
    for (let i = 0; i < 14; i++) {
      const ground = (i - 7) * 112 + 500;
      vector(`M${490 + (i - 7) * 42} 330L${ground} 418`, '#63798f62', 1.5);
      const x = 68 + i * 64;
      vector(`M${x} 379h28l7 3h-29Z`, i < 6 ? '#a8fff0b0' : i > 7 ? '#ffc095a0' : '#e5ece0ac');
    }
    // Structural planes overlap the sky but keep the actors' paths clear.
    for (const mirror of [false, true]) {
      const x = v => mirror ? 1000 - v : v;
      const d = (values) => values.map(([xx, yy], i) => `${i ? 'L' : 'M'}${x(xx)} ${yy}`).join('');
      linear(`${d([[0, 0], [247, 0], [184, 37], [113, 87], [98, 242], [50, 328], [0, 358]])}Z`, [x(25), 3], [x(160), 338],
        ['#0a1422', '#29445b', '#102439', '#081826'], [0, .32, .67, 1]);
      vector(d([[234, 2], [173, 41], [99, 80], [83, 242], [40, 322], [2, 344]]), '#82b9cc99', 3);
      vector(`${d([[0, 90], [37, 71], [79, 83], [62, 237], [21, 281], [0, 272]])}Z`, '#2e59717b');
      vector(d([[26, 47], [76, 35], [112, 62], [49, 113], [44, 197], [73, 225], [36, 281], [7, 289]]), '#7799b36b', 2.5);
      vector(d([[246, 0], [229, 45], [156, 100], [123, 214], [99, 241]]), mirror ? '#df9169a0' : '#61dbd9a8', 2.4);
      vector(d([[259, 0], [239, 51], [163, 109], [134, 219], [103, 250]]), '#678baa7c', 1.4);
      for (let i = 0; i < 5; i++) {
        const y = 125 + i * 22;
        const warm = mirror ? '#ffe0a6bc' : '#a9fff5c7';
        vector(`${d([[29, y], [54, y - 8], [53, y], [29, y + 8]])}Z`, warm);
      }
      glow(x(50), 110, 67, [mirror ? '#ffae6533' : '#63f9ee40', '#6786a600'], [0, 1]);
      for (const y of [65, 237, 281, 322]) circle(x(39), y, 2.9, '#b8c2cba8');
    }
    vector('M0 316L149 318L283 312M1000 315L852 318L716 312', '#759db577', 1.4);
    vector('M0 325L149 327L283 321M1000 324L852 327L716 321', '#142535b0', 3);
    for (let i = 0; i < 1400; i++) { const y = 332 + random() * 88; rect(random() * 1000, y, 1 + random() * 3, 1, '#a7ccf117'); }
  });
  console.log('Built Overline: distant skyline, eclipse light, and suspended steel fight platform.');
}).catch(error => { console.error(error); process.exitCode = 1; });
