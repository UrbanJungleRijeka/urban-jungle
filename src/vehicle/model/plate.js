// Player car, in millimetres. Croatian single-row plate, Narodne novine
// 130/2017, forms 3, 15 and 16. The same artwork fits both bumper meshes.
// Draw the pressed characters as outlines so no installed font is required.
const letters = {
  R: 'M0 65V0H21L30 5L35 13V25L30 33L24 36L36 65H25L14 38H10V65Z M10 9V29H19L25 24V14L19 9Z',
  I: 'M0 0H10V65H0Z',
  2: 'M0 20V12L5 4L13 0H23L31 5L35 12V24L31 31L10 51V56H35V65H0V48L4 42L24 23L25 21V14L20 9H15L10 14V20Z',
  0: 'M0 12L5 4L13 0H22L30 4L35 12V53L30 61L22 65H13L5 61L0 53Z M10 14V51L15 56H20L25 51V14L20 9H15Z',
  6: 'M29 0L13 25L16 24H23L31 29L35 36V53L30 61L22 65H13L5 61L0 53V34L3 25L17 0Z M10 38V51L15 56H20L25 51V38L20 33H15Z',
  '-': 'M0 28H20V37H0Z',
  U: 'M0 0H10V51L15 56H20L25 51V0H35V53L30 61L22 65H13L5 61L0 53Z',
  J: 'M25 0H35V53L30 61L22 65H13L5 61L0 53V43H10V51L15 56H20L25 51Z',
};

function star(g, x, y, radius, points) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = i * Math.PI / points, r = radius * (i % 2 ? .4 : 1);
    g.lineTo(x + r * Math.sin(a), y - r * Math.cos(a));
  }
  g.closePath();
  g.fill();
}

function euroband(g) {
  g.fillStyle = '#063998';
  g.fillRect(0, 0, 44, 110);
  g.fillStyle = '#ffda19';
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    star(g, 23 + 13.3 * Math.sin(a), 29 - 13.3 * Math.cos(a), 2.15, 5);
  }
  g.fillStyle = '#fff';
  g.fill(new Path2D('M8 67H11.5V75H18V67H21.5V87H18V78H11.5V87H8Z M25 67H34L38 70V76L35 79L39 87H35L31.5 79H28.5V87H25Z M28.5 70V76H33L34.5 75V71L33 70Z'), 'evenodd');
}

// The five small shields follow an arc. Simplify the heraldic figures at
// this scale (each one is only about 18 pixels wide in the texture).
function arms(g) {
  const red = '#d81526', gold = '#ffcd27', white = '#fffefa', blue = '#164995';
  g.save();
  g.translate(165, 42);
  const shield = new Path2D('M-20 0H20V25A20 20 0 0 1 -20 25Z');
  g.save();
  g.clip(shield);
  g.fillStyle = white;
  g.fillRect(-20, 0, 40, 45);
  g.fillStyle = red;
  for (let y = 0; y < 5; y++) for (let x = y % 2; x < 5; x += 2) g.fillRect(x * 8 - 20, y * 9, 8, 9);
  g.restore();
  g.strokeStyle = red;
  g.lineWidth = 1.15;
  g.stroke(shield);
  g.translate(0, 46);
  const crest = new Path2D('M-4.25 -49L-5.3 -61L0 -66L5.3 -61L4.25 -49Q0 -50 -4.25 -49Z');
  for (let i = -2; i <= 2; i++) {
    g.save();
    g.rotate(i * .176);
    g.fillStyle = i % 2 ? blue : '#1a91cb';
    g.fill(crest);
    g.lineWidth = .58;
    g.strokeStyle = white;
    g.stroke(crest);
    g.clip(crest);
    g.fillStyle = gold;
    if (i === -2) {
      star(g, 0, -60, 2.6, 6);
      g.fillStyle = white;
      g.fill(new Path2D('M-3.7 -56.5Q0 -52.5 3.7 -56.5Q0 -48.6 -3.7 -56.5Z'));
    } else if (i === -1) {
      g.fillStyle = red;
      g.fillRect(-5, -59, 10, 2.4);
      g.fillRect(-5, -54.5, 10, 2.4);
    } else if (!i) {
      for (const [x, y] of [[-2.4,-59], [2.4,-59], [0,-54]]) {
        g.beginPath();
        g.arc(x, y, 1.85, 0, 2*Math.PI);
        g.fill();
        g.fillRect(x-1.6, y-2.7, 3.2, 1.3);
      }
    } else if (i === 1) {
      g.fill(new Path2D('M-4 -59L-2 -60L-1 -62L0 -58L4 -57L3 -52H2L1.5 -55H-.7L-2 -52H-3L-2 -56L-3 -58Z'));
    } else {
      star(g, 0, -60, 2.5, 6);
      g.fillStyle = white;
      g.fillRect(-5, -57, 10, 5.3);
      g.fillStyle = red;
      g.fillRect(-5, -56.2, 10, 3.7);
      g.fillStyle = '#221d24';
      g.fill(new Path2D('M-4 -55L-2 -55.6L1 -54.5L4 -55.5L2 -53.7H-2Z'));
    }
    g.restore();
  }
  g.restore();
}

export function drawPlate(g, width, height) {
  g.save();
  g.scale(width / 520, height / 110);
  g.beginPath();
  g.roundRect(1, 1, 518, 108, 8);
  g.clip();
  g.fillStyle = '#f6f7f5';
  g.fillRect(0, 0, 520, 110);
  const rim = new Path2D();
  rim.roundRect(4, 4, 512, 102, 5);
  g.lineWidth = 3.6;
  g.strokeStyle = '#101215';
  g.stroke(rim);
  euroband(g);
  arms(g);
  // Keep the registration centred on either side of the arms. The plate
  // shader uses the contrast at each edge to light the embossed lettering.
  g.fillStyle = '#0c0e11';
  function stamp(text, positions) {
    for (let i = 0; i < text.length; i++) {
      g.save();
      g.translate(positions[i], 22.5);
      g.fill(new Path2D(letters[text[i]]), 'evenodd');
      g.restore();
    }
  }
  stamp('RI', [65, 117]);
  stamp('2026-UJ', [199, 246, 293, 340, 386, 417, 464]);
  g.restore();
}
