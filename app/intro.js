(() => {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  if ((location.hash && location.hash !== '#instrukcja') || reducedMotion.matches) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'intro-layer';
  dialog.setAttribute('aria-label', 'Animacja powitalna');
  dialog.append(document.querySelector('#introTemplate').content.cloneNode(true));
  document.body.append(dialog);
  const canvas = dialog.querySelector('canvas'),
    logo = dialog.querySelector('img');
  const g = canvas.getContext('2d', { alpha: false });
  if (!g || !g.roundRect) {
    dialog.remove();
    return;
  }
  const W = 1920,
    H = 1080;
  let aspect, skyX, skyY;
  function resize() {
    const w = dialog.clientWidth,
      h = dialog.clientHeight;
    const scale = Math.min(window.devicePixelRatio || 1, 2560 / w, 1600 / h);
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    aspect = w / h / (W / H);
    skyX = Math.min(1.45, 1 / aspect);
    skyY = skyX * aspect;
  }
  const pi = Math.PI,
    sin = Math.sin,
    lerp = (a, b, k) => a + (b - a) * k;
  function ease(a, b, x) {
    x = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return x * x * (3 - 2 * x);
  }
  let seed = 35289;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function rgb(a, b, v) {
    let m = parseInt(a.slice(1), 16),
      n = parseInt(b.slice(1), 16);
    return (
      '#' +
      [16, 8, 0]
        .map((s) =>
          Math.round(lerp((m >> s) & 255, (n >> s) & 255, v))
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
    );
  }
  function fill(p, c) {
    g.fillStyle = c;
    g.fill(p);
  }
  const paths = new Map();
  function path(d, c) {
    if (!paths.has(d)) paths.set(d, new Path2D(d));
    fill(paths.get(d), c);
  }
  function box(x, y, w, h, c, r = 0) {
    g.fillStyle = c;
    if (!r) g.fillRect(x, y, w, h);
    else {
      g.beginPath();
      g.roundRect(x, y, w, h, r);
      g.fill();
    }
  }
  function disc(x, y, r, c) {
    g.beginPath();
    g.arc(x, y, r, 0, 2 * pi);
    g.fillStyle = c;
    g.fill();
  }
  function gradient(x, y, x1, y1, stops) {
    const grad = g.createLinearGradient(x, y, x1, y1);
    for (let [f, c] of stops) grad.addColorStop(f, c);
    return grad;
  }
  function glow(x, y, r, col, a) {
    g.save();
    g.globalAlpha *= a;
    let f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, col);
    f.addColorStop(0.52, col + '5a');
    f.addColorStop(0.78, col + '17');
    f.addColorStop(1, col + '00');
    box(x - r, y - r, 2 * r, 2 * r, f);
    g.restore();
  }
  const stars = Array.from({ length: 124 }, (_, i) => [
    rnd() * W,
    rnd() * 490,
    1 + rnd() * 1.55,
    i % 15 === 0,
    rnd() * 6,
  ]);
  // Horizon profiles, ordered from the most distant ridge to the foreground.
  const layers = [
    [
      0,
      [
        [0, 455],
        [80, 483],
        [155, 452],
        [212, 480],
        [272, 469],
        [358, 516],
        [450, 538],
        [509, 509],
        [559, 515],
        [621, 465],
        [667, 472],
        [815, 389],
        [866, 433],
        [905, 428],
        [1000, 492],
        [1046, 471],
        [1144, 506],
        [1234, 437],
        [1267, 451],
        [1420, 351],
        [1493, 401],
        [1522, 396],
        [1625, 457],
        [1690, 428],
        [1748, 458],
        [1865, 376],
        [1950, 407],
      ],
    ],
    [
      82,
      [
        [0, 520],
        [90, 553],
        [180, 513],
        [229, 535],
        [282, 522],
        [453, 600],
        [542, 559],
        [605, 574],
        [690, 536],
        [785, 502],
        [826, 510],
        [935, 440],
        [1096, 550],
        [1170, 545],
        [1245, 568],
        [1360, 490],
        [1452, 504],
        [1531, 467],
        [1604, 470],
        [1651, 489],
        [1819, 417],
        [1930, 477],
      ],
    ],
    [
      197,
      [
        [0, 551],
        [157, 657],
        [256, 629],
        [372, 677],
        [513, 628],
        [601, 596],
        [708, 555],
        [858, 592],
        [975, 618],
        [1122, 535],
        [1273, 593],
        [1421, 536],
        [1610, 592],
        [1832, 502],
        [1930, 511],
      ],
    ],
    [
      350,
      [
        [0, 635],
        [144, 700],
        [332, 741],
        [567, 648],
        [846, 746],
        [1100, 640],
        [1257, 617],
        [1495, 692],
        [1765, 562],
        [1960, 674],
      ],
    ],
    [
      590,
      [
        [0, 745],
        [245, 678],
        [385, 733],
        [649, 784],
        [935, 697],
        [1150, 770],
        [1508, 714],
        [1640, 631],
        [1838, 621],
        [1930, 606],
      ],
    ],
  ];
  function ridge([speed, pts], i) {
    const top = [
      [-speed - 180, pts[0][1] + 34],
      [-speed / 2, pts[0][1] - 22],
      ...pts,
      [2100, pts.at(-1)[1] + 16],
    ];
    let d = 'M-900 1500 L' + top[0].join(' ');
    if (i < 2) {
      for (let j = 1; j < top.length - 1; j++) {
        let [x, y] = top[j],
          [ax, ay] = top[j - 1],
          [bx, by] = top[j + 1];
        let r = 0.16;
        d +=
          ' L' +
          [lerp(x, ax, r), lerp(y, ay, r)].join(' ') +
          ' Q' +
          [x, y, lerp(x, bx, r), lerp(y, by, r)].join(' ');
      }
    } else {
      for (let j = 1; j < top.length; j++) {
        const [a, b] = top[j - 1],
          [x, y] = top[j];
        d += ' C' + [a + 0.33 * (x - a), b, a + 0.7 * (x - a), y, x, y].join(' ');
      }
    }
    d += ' L2200 1500Z';
    let p = new Path2D(d);
    if (i === 4) {
      for (let j = 2; j < top.length; j++) {
        let [a, b] = top[j - 1],
          [x, y] = top[j];
        for (let q = a; q < x; q += 9 + rnd() * 18) {
          const v = (q - a) / (x - a),
            h = lerp(b, y, ease(0, 1, v)) + 7;
          let size = (12 + 42 * rnd()) * ease(790, 630, h);
          if (size < 12) continue;
          let r = size * 0.235;
          p.moveTo(q - r, h);
          p.lineTo(q, h - size);
          p.lineTo(q + r, h);
          p.closePath();
        }
      }
    }
    return [speed, p];
  }
  let mountains = layers.map(ridge);
  function sky(t, pan) {
    let pink = ease(0.45, 3.55, t),
      morning = ease(3.2, 5.77, t);
    const hue = (a, b, c) => rgb(rgb(a, b, pink), c, morning);
    const c1 = hue('#060e28', '#182d59', '#10437c'),
      c2 = hue('#162d58', '#765486', '#437fba'),
      c3 = hue('#374b79', '#ed8386', '#ffc08b'),
      c4 = hue('#666a92', '#ffd393', '#fff2bc');
    box(
      0,
      -300,
      1920,
      1600,
      gradient(0, -170, 0, 645, [
        [0, c1],
        [0.27, c1],
        [0.55, c2],
        [0.78, c3],
        [1, c4],
      ]),
    );
    let sx = 421,
      sy = 630 - ease(2.28, 5.46, t) * 247;
    glow(sx, 546, 695, '#ffb566', 0.81 * pink);
    let starAlpha = 1 - ease(0.88, 3.82, t);
    for (let [x, y, r, s, p] of stars) {
      g.save();
      g.translate(x, y);
      g.scale(skyX, skyY);
      g.globalAlpha = starAlpha * (0.72 + 0.24 * sin(t * 2.35 + p)) * ease(550, 250, y);
      if (s) {
        let q = r * 3.1;
        g.scale(q, q);
        path('M0 -1 Q.1 -.09 .82 0 Q.09 .09 0 1 Q-.1 .09 -.82 0 Q-.09 -.09 0 -1Z', '#fff6da');
      } else disc(0, 0, r, '#e1f3ff');
      g.restore();
    }
    let moon = 1 - ease(0.85, 3.62, t);
    g.save();
    g.translate(1460, 132);
    g.scale(skyX, skyY);
    g.globalAlpha = moon;
    glow(0, 0, 115, '#8dc6ff', 0.28);
    path('M-5 -44 A45 45 0 1 0 43 14 A41 41 0 0 1 -5 -44Z', '#fff7db');
    g.restore();
    const sun = ease(2.65, 4.52, t);
    g.save();
    g.globalAlpha = sun;
    g.translate(sx, sy);
    g.scale(skyX, skyY);
    g.translate(-sx, -sy);
    glow(sx, sy, 364, '#ffda79', 0.8);
    disc(sx, sy, 136, '#ffe68a3a');
    disc(sx, sy, 98, '#ffedab62');
    disc(sx, sy, 73, '#fff8cd');
    g.restore();
    for (let [x, y, w] of [
      [-60, 333, 350],
      [577, 393, 310],
      [998, 304, 237],
      [1481, 257, 392],
      [1670, 291, 162],
      [186, 369, 205],
    ]) {
      g.save();
      g.translate(x + t * 13, y);
      g.scale(w / 400, w / 400);
      g.globalAlpha = 0.13 + 0.33 * pink;
      path(
        'M0 0Q40 -3 77 -5Q101 -22 161 -14Q199 -24 231 -11Q256 -14 302 -6L400 0Z',
        hue('#7297ce', '#ffb499', '#ffedc8'),
      );
      g.restore();
    }
    const colors = [
      hue('#293862', '#b66c80', '#d98877'),
      hue('#1c3058', '#875880', '#a17183'),
      hue('#152847', '#494775', '#6a6591'),
      hue('#0e203b', '#31365f', '#344f7b'),
      hue('#081832', '#192744', '#153557'),
    ];
    mountains.forEach(([speed, p], i) => {
      g.save();
      g.translate(speed * pan, 0);
      fill(p, colors[i]);
      g.restore();
    });
  }
  function rail(y, k, p, t) {
    g.save();
    g.translate(0, y);
    const c = rgb('#132342', '#254569', ease(1.7, 4, t));
    box(0, 0, W, 500, '#09162d');
    box(0, 0, W, 5, '#adc7da');
    box(0, 5, W, 6, c);
    const step = 98 * k;
    p += 960;
    for (let x = (p % step) - step; x < W + step; x += step) {
      g.save();
      g.translate(x, 11);
      g.scale(k, k);
      path('M0 0H44L38 10H-7Z', c);
      g.restore();
    }
    box(0, 11 + 10 * k, W, 3, '#263957');
    g.restore();
  }
  function car(t) {
    // Time, centre X, width and their velocities for the camera move.
    let k = [
      [0, 3410, 3070, -1980, -70],
      [1.25, 1540, 2750, -791, -621],
      [2.52, 1030, 1770, -171, -470],
      [3.17, 941, 1590, -149, 0],
      [3.72, 792, 1640, -510, 207],
      [4.25, 324, 1880, -1451, 587],
      [5.1, -1620, 2280, -2890, 220],
      [7, -7400, 2450, -2900, 0],
    ];
    let i = 0;
    while (i < k.length - 2 && t > k[i + 1][0]) i++;
    let [a, x, w, u, j] = k[i],
      [b, y, h, v, l] = k[i + 1],
      q = (t - a) / (b - a);
    let f = (m, n, r, s) => lerp(m, n, q * q * (3 - 2 * q)) + (b - a) * q * (1 - q) * ((1 - q) * r - q * s);
    let width = f(w, h, j, l);
    return [f(x, y, u, v) - width / 2, width / 1590];
  }
  function train(t, railY, x, k) {
    if (x + 1590 * k < -200) return;
    const day = ease(0.5, 3.3, t),
      paint = (a, b) => rgb(a, b, day);
    const white = paint('#778ebb', '#f7f8ff'),
      edge = paint('#536d9f', '#bdc8db'),
      blue = paint('#114187', '#1056ae'),
      red = paint('#bd344e', '#ed3445'),
      black = '#09172c',
      gray = paint('#314668', '#607494'),
      metal = paint('#819abc', '#a8b7cc');
    g.save();
    g.translate(x, railY);
    g.scale(k, k * aspect);
    g.translate(0, -310);
    box(763, 116, 64, 150, black, 13);
    for (let i = 777; i <= 815; i += 8) box(i, 123, 3, 136, gray, 1.5);
    for (let side of [0, 1]) {
      g.save();
      if (side) {
        g.translate(1590, 0);
        g.scale(-1, 1);
      }
      box(6, 238, 60, 21, black, 3);
      box(0, 233, 14, 30, gray, 3);
      box(169, 240, 596, 45, black, 7);
      box(370, 263, 262, 23, '#213355', 5);
      for (let m of [151, 265, 695]) {
        disc(m, 283, 27, black);
        disc(m, 283, 20, '#354667');
        disc(m, 283, 15, black);
        disc(m, 283, 6, metal);
      }
      box(132, 262, 160, 20, black, 5);
      box(172, 267, 95, 5, '#354667', 2);
      box(175, 81, 588, 47, gray, 9);
      box(315, 73, 125, 23, gray, 6);
      box(478, 67, 108, 24, gray, 6);
      box(471, 75, 120, 7, metal, 3);
      box(348, 75, 76, 6, metal, 2);
      const outline =
        'M31 236 Q34 207 48 191 L110 119 Q136 92 178 92 H753 Q780 92 780 115 V245 Q780 255 769 255 H154 L99 281 H51 Q26 281 31 236Z';
      path(outline, white);
      g.save();
      g.clip(new Path2D(outline));
      path('M23 255 L119 213 H790 V258 H156L112 289 H3Z', blue);
      path('M24 266 L132 244 H790 V259H159 L93 306 H0Z', '#123268');
      box(135, 99, 652, 8, '#ffffff50');
      path('M84 190 L135 139 H787 V214 H163 L145 191Z', black);
      path('M27 196L107 105H140L78 191Z', '#132847');
      path('M47 186L108 117L87 152L57 186Z', '#58749b');
      path('M89 178L128 135Q134 127 153 127H785V137H147Q136 137 130 144Z', red);
      path('M94 181L133 143L154 143V185Z', '#253b60');
      for (let [j, z] of [
        [188, 54],
        [259, 50],
        [327, 78],
        [508, 86],
        [610, 82],
        [707, 53],
      ]) {
        let wc = paint('#fcd885', '#385985');
        box(j, 149, z, 54, wc, 5);
        g.save();
        g.clip(new Path2D('M' + j + ' 150 h' + z + ' v50 h-' + z + 'Z'));
        path('M' + (j + z * 0.55) + ' 148 l-25 55 h15 l26 -55Z', '#ffffff21');
        g.restore();
        box(j + 3, 151, z - 6, 4, '#fff5ce80', 2);
      }
      box(428, 128, 63, 131, edge, 2);
      box(431, 131, 57, 125, white, 2);
      box(437, 151, 18, 53, black, 4);
      box(464, 151, 18, 53, black, 4);
      box(458, 132, 2, 130, gray);
      box(430, 245, 61, 9, edge);
      box(435, 136, 49, 4, edge);
      path('M38 225L48 206L77 195L68 214Z', black);
      path('M42 220L50 208L71 200L65 211Z', side ? '#ff3e42' : '#fff9c9');
      g.restore();
      if (!side) {
        const beam = gradient(56, 0, -445, 0, [
          [0, '#fff5b4ac'],
          [1, '#ffeda400'],
        ]);
        g.globalAlpha = 1 - 0.86 * day;
        path('M52 204L-450 177V329L52 216Z', beam);
        g.globalAlpha = 1;
      }
      glow(56, 210, side ? 27 : 69, side ? '#ff3622' : '#fff7c0', side ? 0.68 : 1 - day * 0.65);
      g.restore();
    }
    g.restore();
  }

  function title(t, tilt) {
    if (t < 4.64) return;
    let pop = ease(4.86, 5.48, t);
    let y = 250,
      anchor = 421,
      sy = 630 - ease(2.28, 5.46, t) * 247 + tilt;
    g.save();
    const bloom = ease(4.65, 5.04, t) * (1 - ease(5.1, 5.64, t));
    glow(anchor, sy, 450, '#fff7b1', 0.58 * bloom);
    glow(anchor, lerp(sy, y, ease(4.65, 5.32, t)), 208, '#fff6b8', 0.8 * bloom);
    g.translate(960, y);
    const scale = Math.min(1.25, 1 / aspect);
    g.scale(scale, scale * aspect);
    g.translate(-960, -y);
    g.globalAlpha = pop;
    const s = 1 - 0.28 * (1 - pop);
    g.drawImage(logo, anchor - 105 * s, y - 140 * s + (1 - pop) * 125, 210 * s, 280 * s);
    g.font = 'bold 180px Arial, sans-serif';
    g.textBaseline = 'alphabetic';
    g.fillStyle = 'white';
    // Fit the wordmark independently of the system font.
    const width = Array.from('WJATECH').reduce((n, c) => n + g.measureText(c).width + 8, 0);
    g.translate(558, 0);
    g.scale(983 / width, 1);
    let pen = 0;
    for (const [i, l] of [...'WJATECH'].entries()) {
      let f = ease(5.04 + i * 0.066, 5.43 + i * 0.066, t);
      g.globalAlpha = f;
      g.fillText(l, pen, y + 66 + 35 * (1 - f));
      pen += g.measureText(l).width + 8;
    }
    g.restore();
  }
  function render(t) {
    g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    g.globalAlpha = 1;
    let tilt = 190 * ease(4.24, 5.85, t),
      pan = ease(-0.5, 6.1, t);
    let [x, k] = car(t);
    // Keep the entire train in view at the widest point of the camera move.
    if (aspect > 1.17) {
      const ratio = 1.17 / aspect;
      x += 795 * k * (1 - ratio);
      k *= ratio;
    }
    let track = 788 + 328 * ease(4.85, 5.86, t);
    g.save();
    g.translate(0, tilt);
    sky(t, pan);
    g.restore();
    rail(track, k, k * (t * 810 + 17), t);
    train(t, track, x, k);
    title(t, tilt);
    if (t < 0.29) {
      g.globalAlpha = 1 - ease(-0.04, 0.29, t);
      box(0, 0, W, H, '#050d21');
      g.globalAlpha = 1;
    }
  }

  let frameId, startTime;
  let timeout = setTimeout(finish, 4000);
  function finish() {
    cancelAnimationFrame(frameId);
    clearTimeout(timeout);
    window.removeEventListener('resize', resize);
    window.removeEventListener('hashchange', finish);
    reducedMotion.removeEventListener('change', finish);
    dialog.remove();
  }
  function play(now) {
    startTime ??= now;
    const time = Math.min(6.6, (now - startTime) / 1000);
    render(time);
    if (time < 6.6) frameId = requestAnimationFrame(play);
    else {
      dialog.addEventListener('transitionend', finish, { once: true });
      dialog.classList.add('closing');
      clearTimeout(timeout);
      timeout = setTimeout(finish, 350);
    }
  }
  dialog.querySelector('button').onclick = finish;
  dialog.addEventListener('cancel', finish);
  window.addEventListener('hashchange', finish);
  reducedMotion.addEventListener('change', finish);
  dialog.showModal();
  logo.decode().then(() => {
    if (!dialog.isConnected) return;
    clearTimeout(timeout);
    timeout = setTimeout(finish, 8500);
    resize();
    window.addEventListener('resize', resize);
    frameId = requestAnimationFrame(play);
  }, finish);
})();
