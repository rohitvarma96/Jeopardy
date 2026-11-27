const fs = require('node:fs');
const path = require('node:path');
const CanvasKitInit = require('canvaskit-wasm/bin/full/canvaskit.js');

const output = path.resolve(path.dirname(process.argv[1]), '..', 'assets', 'images', 'relay-interface');

CanvasKitInit({}).then(ck => {
  fs.mkdirSync(output, { recursive: true });

  function image(name, width, height, draw) {
    const surface = ck.MakeSurface(width, height);
    if (!surface) throw new Error(`Could not create the ${name} art surface.`);
    try {
      const canvas = surface.getCanvas();
      canvas.clear(ck.TRANSPARENT);
      draw(canvas);
      surface.flush();
      const snapshot = surface.makeImageSnapshot();
      try {
        const bytes = snapshot.encodeToBytes();
        if (!bytes) throw new Error(`Could not encode ${name}.`);
        fs.writeFileSync(path.join(output, `${name}.png`), bytes);
      } finally { snapshot.delete(); }
    } finally { surface.delete(); }
  }

  function key(name, colors, stops, edge) {
    image(name, 400, 180, canvas => {
      const shape = ck.Path.MakeFromSVGString('M48 0H400L352 180H0Z');
      if (!shape) throw new Error('Invalid angled dock silhouette.');
      const paint = new ck.Paint();
      const gradient = ck.Shader.MakeLinearGradient([19, 0], [260, 230], colors.map(c => ck.parseColorString(c)), stops, ck.TileMode.Clamp);
      try {
        paint.setAntiAlias(true);
        paint.setShader(gradient);
        canvas.drawPath(shape, paint);
        paint.setShader(null);
        canvas.save();
        canvas.clipPath(shape, ck.ClipOp.Intersect, true);
        paint.setColor(ck.parseColorString(edge));
        canvas.drawRect(ck.LTRBRect(0, 0, 400, 2), paint);
        paint.setColor(ck.Color(5, 8, 17, .36));
        canvas.drawRect(ck.LTRBRect(0, 176, 400, 180), paint);
        canvas.restore();
      } finally { gradient.delete(); paint.delete(); shape.delete(); }
    });
  }

  key('dock-rest', ['#344250', '#1c2738', '#101723'], [0, .48, 1], '#617485');
  key('dock-selected', ['#fcff98', '#effa51', '#b4c02b', '#a3ab2a'], [0, .67, .68, 1], '#ffffc6');
  key('cutline-key', ['#262924', '#181a16', '#121411'], [0, .34, 1], '#6c7163');
  key('cutline-key-active', ['#e4ff8f', '#c4ff39', '#a4e329'], [0, .24, 1], '#f3ffd5');

  function poster(name, shades, facet, line, mark) {
    image(name, 640, 760, canvas => {
      const paint = new ck.Paint();
      const colors = values => values.map(value => ck.parseColorString(value));
      const gradient = ck.Shader.MakeLinearGradient([42, 0], [552, 742], colors(shades), [0, .59, 1], ck.TileMode.Clamp);
      function vector(path, color, width = 0) {
        const shape = ck.Path.MakeFromSVGString(path);
        if (!shape) throw Error(`Invalid Cutline poster path for ${name}`);
        try {
          paint.setColor(ck.parseColorString(color));
          paint.setStyle(width ? ck.PaintStyle.Stroke : ck.PaintStyle.Fill);
          if (width) paint.setStrokeWidth(width);
          canvas.drawPath(shape, paint);
        } finally { shape.delete(); }
      }
      try {
        paint.setAntiAlias(true);
        paint.setShader(gradient);
        canvas.drawRect(ck.LTRBRect(0, 0, 640, 760), paint);
        paint.setShader(null);
        vector('M640 50V760H267L587 315H511L337 554H147L505 50Z', facet);
        vector('M640 235L496 429H586L640 357ZM0 632L96 505H112L0 656Z', facet);
        vector('M0 22H152L160 14H315M640 0L393 351H450M640 720H570L554 738H389', line, 1.4);
        vector('M510 106L525 85H596L581 106ZM0 0H107L94 10H0ZM621 742H640V755H612Z', mark);
        for (let i = 0; i < 38; ++i) {
          const x = 432 + i * 5;
          vector(`M${x} 739V${i % 5 === 0 ? 724 : 731}`, line, 1);
        }
      } finally { gradient.delete(); paint.delete(); }
    });
  }
  poster('cutline-dark', ['#292c25', '#141611', '#0b0d0a'], '#a1b78b0f', '#d2e0c039', '#c4ff39');
  poster('cutline-red', ['#9d2834', '#591b24', '#170e12'], '#ffd0ca21', '#f8cec455', '#f4beb6');
  poster('cutline-paper', ['#f6f5ed', '#e8e7de', '#cbcdc4'], '#50594a20', '#282c294f', '#141813');

  function finish(name, shades, bright) {
    image(name, 384, 160, canvas => {
      const paint = new ck.Paint();
      const gradient = ck.Shader.MakeLinearGradient([10, 0], [234, 164],
        shades.map(c => ck.parseColorString(c)), [0, .42, .82, 1], ck.TileMode.Clamp);
      const facet = ck.Path.MakeFromSVGString('M384 0H312L245 160H384Z');
      const reflection = ck.Path.MakeFromSVGString('M0 0H264L212 10H0Z');
      if (!facet || !reflection) throw new Error(`Invalid facets for ${name}.`);
      try {
        paint.setAntiAlias(true);
        paint.setShader(gradient);
        canvas.drawRect(ck.LTRBRect(0, 0, 384, 160), paint);
        paint.setShader(null);
        paint.setColor(ck.Color(2, 7, 18, bright ? .14 : .28));
        canvas.drawPath(facet, paint);
        paint.setColor(ck.Color(255, 248, 222, bright ? .27 : .10));
        canvas.drawPath(reflection, paint);
        paint.setColor(ck.Color(2, 6, 14, bright ? .28 : .61));
        canvas.drawRect(ck.LTRBRect(0, 153, 384, 160), paint);
        paint.setColor(ck.Color(255, 255, 255, bright ? .31 : .17));
        canvas.drawRect(ck.LTRBRect(0, 0, 384, 1), paint);
        let sample = 37;
        for (let i = 0; i < 950; i++) {
          sample = (Math.imul(sample, 1664525) + 1013904223) >>> 0;
          const x = (sample >>> 16) % 384;
          const y = (sample & 65535) % 160;
          paint.setColor(i % 3 ? ck.Color(255, 255, 255, .027) : ck.Color(0, 0, 0, .073));
          canvas.drawRect(ck.XYWHRect(x, y, 1 + (sample & 3), 1), paint);
        }
      } finally { reflection.delete(); facet.delete(); gradient.delete(); paint.delete(); }
    });
  }

  finish('finish-alloy', ['#3C5063', '#263445', '#182436', '#111B29'], false);
  finish('finish-graphite', ['#263546', '#172230', '#121B27', '#0B121E'], false);
  finish('finish-signal', ['#FFA1A5', '#FF6C7D', '#F55068', '#EC4762'], true);
  finish('finish-charge', ['#FFFFBD', '#F4FB65', '#DCE64F', '#C7D440'], true);
  finish('finish-chalk', ['#FFF7E3', '#ECE5D2', '#D7D1C4', '#BFB7AD'], true);

  image('world-grade', 896, 480, canvas => {
    const paint = new ck.Paint();
    const shade = ck.Shader.MakeLinearGradient([0, 0], [0, 480],
      [ck.Color(6, 12, 24, .73), ck.Color(9, 15, 26, .12), ck.Color(8, 13, 23, .24), ck.Color(5, 9, 17, .91)],
      [0, .28, .56, 1], ck.TileMode.Clamp);
    const lamp = ck.Shader.MakeRadialGradient([407, 140], 310,
      [ck.Color(247, 62, 84, .19), ck.Color(183, 34, 66, .07), ck.TRANSPARENT], [0, .48, 1], ck.TileMode.Clamp);
    try {
      paint.setShader(shade);
      canvas.drawRect(ck.LTRBRect(0, 0, 896, 480), paint);
      paint.setShader(lamp);
      canvas.drawRect(ck.LTRBRect(0, 0, 896, 480), paint);
    } finally { lamp.delete(); shade.delete(); paint.delete(); }
  });

  image('receiver', 448, 448, canvas => {
    const center = 224;
    const paint = new ck.Paint();
    const halo = ck.Shader.MakeRadialGradient([center, center], 215,
      [ck.Color(211, 239, 61, .22), ck.Color(97, 171, 153, .12), ck.TRANSPARENT], [0, .51, 1], ck.TileMode.Clamp);
    const rings = ck.Path.MakeFromSVGString(
      'M106 37H176M272 37H342L411 106V176M411 272V342L342 411H272M176 411H106L37 342V272M37 176V106L106 37' +
      'M108 127L150 85H298L363 150V298L298 363H150L85 298V150M146 224H188M260 224H302M224 146V188M224 260V302',
    );
    if (!rings) throw new Error('Invalid receiver geometry.');
    try {
      paint.setAntiAlias(true);
      paint.setShader(halo);
      canvas.drawCircle(center, center, 219, paint);
      paint.setShader(null);
      paint.setStyle(ck.PaintStyle.Stroke);
      paint.setStrokeWidth(2);
      paint.setColor(ck.Color(164, 185, 204, .62));
      canvas.drawPath(rings, paint);
      paint.setStrokeWidth(1);
      for (const radius of [72, 110, 153, 175]) {
        paint.setColor(ck.Color(105, 164, 162, radius === 153 ? .56 : .28));
        canvas.drawCircle(center, center, radius, paint);
      }
      for (let i = 0; i < 56; i++) {
        const angle = i * Math.PI / 28;
        const major = i % 7 === 0;
        const x = Math.cos(angle), y = Math.sin(angle);
        paint.setStrokeWidth(major ? 3 : 1.5);
        paint.setColor(major ? ck.Color(238, 250, 54, .9) : ck.Color(205, 230, 232, .54));
        canvas.drawLine(center + 157 * x, center + 157 * y,
          center + (major ? 171 : 164) * x, center + (major ? 171 : 164) * y, paint);
      }
    } finally { halo.delete(); paint.delete(); rings.delete(); }
  });
  console.log('Built Relay dock plates, receiver artwork, component finishes and scene grade.');
}).catch(error => { console.error(error); process.exitCode = 1; });
