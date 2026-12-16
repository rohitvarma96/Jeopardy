const fs = require('node:fs');
const path = require('node:path');
const CanvasKitInit = require('canvaskit-wasm/bin/full/canvaskit.js');

const output = path.resolve(path.dirname(process.argv[1]), '..', 'assets', 'images', 'relay-units');
const ink = '#090f1b';
const chalk = '#fff1d3';

// Palettes run from reflected light through enamel to the unlit material.
const units = {
  science: {
    palette: ['#edffad', '#b7ef63', '#4d983e', '#143f2f'],
    field: 'M0 27H28L51 50H97L127 20H152M0 42H21L45 66H103L135 34H152M0 58H14L37 82H112L143 48H152',
    mark: ({ metal, part, line, dot, p }) => {
      metal('M53 9L79 20L74 33L69 31L60 51L77 73L72 89L59 93L15 83L9 71L44 43L53 24L48 22Z');
      part('M61 29L55 51L69 73L66 83L19 76L17 72L49 47L57 27Z', p[3]);
      part('M24 68L37 58L50 63L59 61L67 74L64 82L19 75Z', p[1]);
      part('M28 72L39 66L66 76L64 82L22 76Z', p[2]);
      line('M53 16L73 24M16 72L44 49', p[0], 3);
      dot(48, 58, 3, p[0]); dot(55, 72, 3, p[3]); dot(32, 70, 2.5, p[3]);
      metal('M81 42L87 48L94 49L88 54L86 61L82 55L75 53L80 49Z');
    },
  },
  sports: {
    palette: ['#fff2af', '#ffb845', '#c55729', '#562035'],
    field: 'M0 4L152 86M0 19L121 85M0 31L92 83M0 45L66 83M0 61L43 84M43 0L152 59M77 0L152 42',
    mark: ({ metal, part, line, p }) => {
      metal('M6 68L27 53L20 71L43 70L27 83L11 83L18 74Z');
      metal('M69 19L91 17L85 25L98 26L78 44L83 32L65 35Z');
      metal('M50 14C70 12 85 23 87 43C90 62 75 80 54 84C33 87 17 76 16 56C14 35 28 17 50 14Z');
      part('M22 59C33 74 50 77 67 64C79 56 84 45 84 36C94 61 74 83 53 84C36 86 24 77 22 59Z', p[3]);
      line('M23 36C45 27 77 40 73 73M38 80C32 62 40 35 63 16M17 57C36 58 65 44 77 26', p[3], 4.5);
      line('M26 36Q35 23 48 21M14 75L25 68M78 24L89 21', p[0], 3);
    },
  },
  history: {
    palette: ['#ffdfab', '#d9954a', '#9c583d', '#4c2631'],
    field: 'M0 18H152M0 34H152M0 64H152M18 0V86M35 0V86M117 0V86M134 0V86M0 75H31L52 86H100L121 75H152',
    mark: ({ metal, part, line, p }) => {
      metal('M26 76V42L33 28L48 16L61 12L76 21L85 36V76H91V88H11V76Z');
      part('M44 77V49L50 38L59 33L68 37L72 48V77Z', ink);
      part('M29 74V48L34 42H42V74ZM75 43L83 47V74H75Z', p[3]);
      part('M51 17L61 10L70 17L64 31L57 34Z', p[0]);
      part('M11 77H91L86 89H7Z', p[2]);
      line('M31 38L37 29L51 20M15 78H84M26 83H61M33 49V68M78 49V64', p[0], 3);
      line('M21 77V60L15 54', p[1], 4);
    },
  },
  'movies-tv': {
    palette: ['#ffe4c7', '#ff8269', '#c83d5e', '#531b42'],
    field: 'M0 45L152 12M0 56L152 23M0 64L152 31M0 82L152 49M11 46V52M25 43V49M126 21V27M140 18V24',
    mark: ({ metal, part, line, p }) => {
      metal('M12 38H88V72L80 84H21L12 77Z');
      part('M21 48H80V72L75 76H23Z', p[3]);
      part('M42 49L66 62L42 75Z', chalk);
      metal('M9 32L79 13L87 28L16 47Z');
      part('M25 28L34 25L44 40L35 42ZM53 21L63 18L73 32L63 35Z', p[3]);
      line('M16 33L78 17M24 82H63', p[0], 2.8);
      part('M73 49H80V55H73ZM22 69H29V75H22Z', p[1]);
    },
  },
  space: {
    palette: ['#eef5ff', '#b9b6ff', '#745cd7', '#2b2165'],
    field: 'M-8 63C17 25 75 4 137 13C176 21 154 50 123 60C93 78 29 90 5 81C-9 76 -10 71 -8 63ZM-3 53C22 17 79 -4 143 6M0 76C50 98 131 67 152 47',
    mark: ({ metal, part, line, dot, p }) => {
      line('M9 69C9 55 77 15 90 32', p[2], 6);
      metal('M56 18C76 18 85 35 83 52C82 71 68 83 49 83C27 83 17 67 21 48C25 32 38 18 56 18Z');
      part('M23 62C42 71 71 53 81 47C82 67 70 82 49 83C34 83 25 76 23 62Z', p[3]);
      line('M26 49Q38 31 55 27M9 69C14 81 89 49 90 32', p[0], 4.5);
      line('M15 77C26 83 77 62 89 49', p[2], 2.6);
      part('M82 9L86 18L95 21L86 25L82 34L79 25L70 21L79 18Z', p[0]);
      dot(12, 37, 3, p[1]); dot(79, 77, 3.5, p[1]);
    },
  },
  technology: {
    palette: ['#e2fcff', '#69daff', '#257cd4', '#173b77'],
    field: 'M0 15H29L48 33H106L130 9H152M0 35H26L48 56H112L138 30H152M0 69H38L57 79H119L140 59H152M0 51H19M118 66L131 80H152',
    mark: ({ metal, part, line, p }) => {
      part('M18 20H28V32H18ZM11 39H27V48H11ZM8 56H27V65H8ZM10 74H28V82H10ZM70 19H86V28H70ZM74 37H92V46H74ZM76 57H94V66H76ZM70 76H88V84H70Z', p[1]);
      metal('M34 14H77L84 25V71L69 88H21V31Z');
      part('M36 27H69L73 33V66L62 76H31V35Z', p[3]);
      metal('M50 35L67 49L61 64L42 71L36 53Z');
      part('M50 43L58 51L53 61L44 57Z', p[0]);
      line('M25 32L37 19H73M24 78H63L75 66', p[0], 3);
      line('M25 49H29M70 47H77M25 58H29M70 56H77', p[1], 2.5);
    },
  },
  geography: {
    palette: ['#dbffe8', '#72d6b5', '#238c96', '#174758'],
    field: 'M-4 53L24 31L45 53L74 13L97 37L119 23L158 55M-4 63L24 41L45 62L74 24L97 48L119 32L158 65M-4 74L24 51L45 72L75 35L96 59L119 42L158 76',
    mark: ({ metal, part, line, p }) => {
      metal('M12 32L35 22L57 31L86 18L91 72L63 86L40 77L8 91Z');
      part('M35 25L57 33L63 82L40 73Z', p[3]);
      part('M15 64L25 49L36 46L52 60L67 62L81 44L87 48L90 70L63 83L40 75L10 88Z', p[2]);
      line('M12 69L26 52L36 49L53 64L66 67L84 49M11 78L27 63L37 60L52 73L64 76L88 59', p[0], 3);
      part('M76 16C89 15 94 29 86 37L75 49L68 38C58 29 65 17 76 16Z', '#f5a461', true);
      part('M72 25H81V33H72Z', p[3]);
    },
  },
  music: {
    palette: ['#ffe6fb', '#fe9cd4', '#cd4ca6', '#4f255d'],
    field: 'M0 51H17L23 38L29 65L37 27L44 61L52 43L61 51H92L101 27L110 68L118 42L126 54H152M0 71H152M0 23H152',
    mark: ({ metal, part, line, dot, p }) => {
      metal('M15 41L28 22H82L92 34V70L78 83H17L8 72Z');
      part('M24 42L32 33H79L84 39V68L76 75H20V48Z', p[3]);
      part('M25 52H31V64H25ZM37 44H44V70H37ZM50 36H57V71H50ZM63 47H70V67H63ZM76 53H81V61H76Z', p[0]);
      line('M16 43L30 25H78M22 80H67', p[0], 3);
      dot(85, 34, 2.8, chalk); dot(14, 69, 2.2, p[1]);
      part('M50 11H59V17H50ZM64 13H71V17H64Z', p[1]);
    },
  },
  // Placeholder crests for the categories added with the question banks (to be redrawn by design).
  literature: {
    palette: ['#fff8d4', '#f5d76e', '#b98a2c', '#4a3417'],
    field: 'M0 30H58M68 30H152M0 44H38M48 44H118M128 44H152M0 58H80M90 58H152M0 72H28M38 72H152',
    mark: ({ metal, part, line, dot, p }) => {
      metal('M10 26L48 20L50 23L52 20L90 26V80L52 74L50 77L48 74L10 80Z');
      part('M16 31L46 26V70L16 75Z', p[0]);
      part('M54 26L84 31V75L54 70Z', p[0]);
      line('M21 38L41 35M21 46L41 43M21 54L41 51M21 62L35 60M59 35L79 38M59 43L79 46M59 51L79 54M59 59L73 61', p[3], 2.5);
      line('M50 23V77', p[2], 3);
      part('M64 17H72V40L68 36L64 40Z', p[1], true);
      dot(50, 85, 2.5, p[1]);
    },
  },
  art: {
    palette: ['#f6e6ff', '#d08bff', '#8a4bc4', '#3a1f5c'],
    field: 'M8 112V44L37 24L66 44V112M86 112V44L115 24L144 44V112M0 14H152',
    mark: ({ metal, part, line, dot, p }) => {
      metal('M12 36L50 13L88 36V42H12Z');
      metal('M12 80H88V90H12Z');
      part('M25 35L50 20L75 35Z', p[3]);
      part('M20 46H29V78H20ZM36 46H45V78H36ZM55 46H64V78H55ZM71 46H80V78H71Z', p[0]);
      line('M14 44H86M10 92H90', p[1], 3);
      dot(50, 29, 3, p[1]);
    },
  },
  '50-50': {
    palette: ['#fff3b9', '#ffc83d', '#c5771c', '#563418'],
    field: 'M0 35H37L58 19V67L37 51H0M152 35H115L94 19V67L115 51H152',
    mark: ({ metal, part, line, p }) => {
      metal('M22 18L45 28V83L14 71L8 59L11 34Z');
      metal('M54 17L83 26L94 39L88 66L76 80L54 86Z');
      part('M16 39L36 46V66L15 58Z', p[3]);
      part('M61 41L86 32L81 56L61 64Z', p[3]);
      part('M19 41L37 49V55L18 51ZM61 47L82 39L80 46L61 54Z', p[0]);
      line('M14 35L23 23L40 30M59 22L81 29M59 80L75 74', p[0], 3.5);
    },
  },
  'extra-time': {
    palette: ['#e6feff', '#43e2ff', '#158fc9', '#174775'],
    field: 'M0 22H152M0 70H152M29 5L54 46L29 87M123 5L98 46L123 87M0 46H25M127 46H152',
    mark: ({ metal, part, line, p }) => {
      metal('M22 13H79L86 20L81 31H73L68 42L61 49L68 56L74 69H83L88 78L80 87H19L13 78L19 69H27L33 56L40 49L33 42L27 31H17L13 22Z');
      part('M36 31H65L58 43L51 48L58 54L66 69H35L41 55L48 48L41 43Z', p[3]);
      part('M37 31H65L57 41L51 44L43 41ZM33 71L39 63L51 58L62 63L68 71Z', p[0]);
      line('M22 19H72M20 79H77M25 33L30 45M73 55L78 65', p[0], 3.5);
    },
  },
  'second-chance': {
    palette: ['#e8eefb', '#a1acc8', '#6c7fa1', '#303850'],
    field: 'M2 20H43L52 27H108L117 34H152M2 57H43L52 64H108L117 71H152M14 6L4 16M36 6L4 38M58 6L4 60M148 30L96 82M148 52L118 82',
    mark: ({ metal, part, line, p }) => {
      metal('M18 28L34 15L65 12L84 25L91 48L84 72L64 86L42 87L30 76L44 65L60 68L71 58L75 44L66 32L54 28L43 33L32 47L54 47L28 67L11 56L9 34L18 41Z');
      part('M52 38H65L72 47L67 58L55 62L45 55Z', p[3]);
      line('M34 22L54 17L65 18L77 26M57 80L74 72', p[0], 3.5);
      part('M58 46L63 51L55 55L52 50Z', p[0]);
    },
  },
  'double-damage': {
    palette: ['#fff2ce', '#ffa26b', '#df5744', '#632a40'],
    field: 'M0 21H47L33 44H75L53 80M77 10H129L111 38H152M122 56L103 83H96M0 58H27L15 80H0',
    mark: ({ metal, part, line, p }) => {
      metal('M14 17H54L37 40H55L20 83L27 53H8L22 33H6Z');
      metal('M62 17H96L81 38H95L57 86L64 56H49L65 34H55Z');
      part('M11 48H33L28 64L47 43H32L45 24H25Z', p[3]);
      part('M55 51H71L65 67L87 41H77L89 24H66Z', p[3]);
      line('M15 22H42L26 43M64 22H85L71 40', p[0], 4);
      line('M24 73L46 48M60 77L84 48', p[1], 3);
    },
  },
  'mind-shield': {
    palette: ['#f9e7ff', '#c291ff', '#7d50ce', '#352465'],
    field: 'M0 14H30L75 71L122 14H152M0 29H23L75 86L130 29H152M0 51H27L49 76M152 51H125L103 76',
    mark: ({ metal, part, line, p }) => {
      metal('M50 8L89 24L85 57L72 76L50 92L27 76L13 56L10 24Z');
      part('M50 22L76 32L74 54L63 69L50 79L34 68L24 51L22 32Z', p[3]);
      part('M50 22L76 32L65 40L50 34L36 39L22 32ZM24 51L41 59L50 79L34 68Z', p[2]);
      metal('M50 34L65 53L50 68L35 53Z');
      part('M50 39L57 50L50 55L43 50Z', p[0]);
      line('M16 28L49 14L79 26M50 85L70 69L79 54', p[0], 3.5);
    },
  },
  'streak-saver': {
    palette: ['#e3ffd6', '#59d7ac', '#25998c', '#154f56'],
    field: 'M0 66H32L55 42H86L111 13H152M0 80H37L61 55H93L119 26H152M0 53H25L46 29H79L102 0',
    mark: ({ metal, part, line, p }) => {
      metal('M23 34L36 19L57 12L76 17L87 31L80 52L67 64L50 65L55 53L69 46L75 32L67 25L52 25L42 32L36 46L18 52Z');
      metal('M19 47L41 35L53 39L47 52L34 54L26 67L32 76L47 77L59 72L64 60L82 54L77 72L63 86L41 92L20 84L11 68Z');
      part('M45 43L55 37L64 41L59 53L49 59L39 55Z', p[3]);
      line('M21 45L31 28L51 17L66 18M15 67L21 54L39 41M28 83L42 87L61 81L71 70', p[0], 3.5);
      part('M46 50L55 41L58 46L49 54Z', p[0]);
    },
  },
};

function neutralize(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map(x => parseInt(x, 16));
  const value = Math.round(.24 * r + .60 * g + .16 * b);
  return [Math.round(value * .66), Math.round(value * .69 + 3), Math.round(value * .73 + 7)];
}

CanvasKitInit({}).then(ck => {
  fs.mkdirSync(output, { recursive: true });
  const parsed = hex => ck.parseColorString(hex);
  function image(name, width, height, draw) {
    const surface = ck.MakeSurface(width, height);
    if (!surface) throw Error(`Could not create artwork surface for ${name}`);
    const paint = new ck.Paint();
    paint.setAntiAlias(true);
    paint.setStrokeJoin(ck.StrokeJoin.Round);
    paint.setStrokeCap(ck.StrokeCap.Round);
    try {
      const canvas = surface.getCanvas();
      canvas.clear(ck.TRANSPARENT);
      draw(canvas, paint);
      surface.flush();
      const frame = surface.makeImageSnapshot();
      try {
        const bytes = frame.encodeToBytes();
        if (!bytes) throw Error(`Could not encode ${name}`);
        fs.writeFileSync(path.join(output, `${name}.png`), bytes);
      } finally { frame.delete(); }
    } finally { paint.delete(); surface.delete(); }
  }
  function shape(d, step) {
    const vector = ck.Path.MakeFromSVGString(d);
    if (!vector) throw Error(`Invalid Relay unit path: ${d}`);
    try { step(vector); } finally { vector.delete(); }
  }

  const devices = new Set(['50-50', 'extra-time', 'second-chance', 'double-damage', 'mind-shield', 'streak-saver']);
  for (const [id, { palette: p, field, mark }] of Object.entries(units)) {
    for (const dormant of [false, true]) {
      image(`${id}${dormant ? '-cold' : ''}`, 112, 112, (canvas, paint) => {
        canvas.scale(1.12, 1.12);
        const color = hex => dormant ? ck.Color(...neutralize(hex), 1) : parsed(hex);
        const enamel = ck.Shader.MakeLinearGradient([22, 13], [69, 84], p.map(color), [0, .36, .66, 1], ck.TileMode.Clamp);
        function draw(vector, c, width = 0) {
          paint.setColor(color(c));
          paint.setStyle(width ? ck.PaintStyle.Stroke : ck.PaintStyle.Fill);
          if (width) paint.setStrokeWidth(width);
          canvas.drawPath(vector, paint);
        }
        try {
          mark({
            p,
            metal: d => shape(d, vector => {
              draw(vector, ink, 5.5);
              paint.setStyle(ck.PaintStyle.Fill);
              paint.setShader(enamel);
              canvas.drawPath(vector, paint);
              paint.setShader(null);
            }),
            part: (d, c, outline) => shape(d, vector => {
              if (outline) draw(vector, ink, 4.5);
              draw(vector, c);
            }),
            line: (d, c, width) => shape(d, vector => draw(vector, c, width)),
            dot: (x, y, radius, c) => {
              paint.setStyle(ck.PaintStyle.Fill);
              paint.setColor(color(c));
              canvas.drawCircle(x, y, radius, paint);
            },
          });
        } finally { enamel.delete(); }
      });
    }
    if (devices.has(id)) image(`${id}-schematic`, 280, 280, (canvas, paint) => {
      canvas.scale(2.8, 2.8);
      function draw(d, fill, width) {
        shape(d, vector => {
          paint.setColor(parsed(fill));
          paint.setStyle(width ? ck.PaintStyle.Stroke : ck.PaintStyle.Fill);
          if (width) paint.setStrokeWidth(width);
          canvas.drawPath(vector, paint);
        });
      }
      mark({
        p: ['#f6f5ed', '#c4ff39', '#7c8873', '#3f4638'],
        metal: d => { draw(d, '#10150dcc'); draw(d, '#e8e7de', 1.1); },
        part: (d, color) => draw(d, `${color}78`, .55),
        line: (d, color) => draw(d, color, .90),
        dot: (x, y, radius, color) => {
          paint.setColor(parsed(color));
          paint.setStyle(ck.PaintStyle.Stroke);
          paint.setStrokeWidth(.8);
          canvas.drawCircle(x, y, radius, paint);
        },
      });
    });
    image(`${id}-field`, 152, 112, (canvas, paint) => {
      const lamp = ck.Shader.MakeRadialGradient([77, 30], 84, [parsed(p[2]), parsed(p[3]), parsed(ink)],
        [0, .63, 1], ck.TileMode.Clamp);
      const fade = ck.Shader.MakeLinearGradient([0, 32], [0, 106],
        [ck.Color(5, 10, 19, 0), ck.Color(5, 10, 19, .24), ck.Color(5, 10, 19, .98)], [0, .57, 1], ck.TileMode.Clamp);
      try {
        const bounds = ck.XYWHRect(0, 0, 152, 112);
        paint.setShader(lamp);
        canvas.drawRect(bounds, paint);
        paint.setShader(null);
        paint.setStyle(ck.PaintStyle.Stroke);
        paint.setStrokeWidth(1.6);
        const [r, g, b] = parsed(p[0]).map(v => v * 255);
        paint.setColor(ck.Color(r, g, b, .27));
        shape(field, vector => canvas.drawPath(vector, paint));
        paint.setStyle(ck.PaintStyle.Fill);
        let seed = 19;
        for (let i = 0; i < 220; i++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          paint.setColor(ck.Color(r, g, b, i % 5 ? .09 : .18));
          canvas.drawRect(ck.XYWHRect((seed >>> 16) % 152, (seed & 65535) % 86, i % 3 + 1, 1), paint);
        }
        paint.setColor(ck.WHITE);
        paint.setShader(fade);
        canvas.drawRect(bounds, paint);
        paint.setShader(null);
        paint.setColor(ck.Color(r, g, b, .64));
        shape('M0 0H42L34 3H0ZM152 0V20L149 16V0ZM8 105H31L27 107H8ZM118 105H125V107H118ZM129 105H136V107H129ZM140 105H147V107H140Z',
          vector => canvas.drawPath(vector, paint));
      } finally { fade.delete(); lamp.delete(); }
    });
  }
  console.log(`Built ${Object.keys(units).length} Relay crest and device sets (full color, dormant and field).`);
}).catch(error => { console.error(error); process.exitCode = 1; });
