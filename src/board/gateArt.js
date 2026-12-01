// The same paint identifies a lane on its rails and on both of its gates.
export const LANE_PAINT = [
  { light: '#ffb5a3', body: '#e53b34', edge: '#952820' },
  { light: '#9abaff', body: '#2355d4', edge: '#173176' },
  { light: '#d8b7ff', body: '#8242cb', edge: '#4d257d' },
  { light: '#ffd0e3', body: '#e45391', edge: '#912653' },
];

export function drawGateArt(g, gate, S, number, font) {
  const { cx, cy, rot, which, li } = gate;
  const entry = which === 'entry';
  const paint = LANE_PAINT[li % LANE_PAINT.length];
  const corner = entry ? 0.18 : 0.075;

  g.save();
  g.translate(cx, cy);
  g.rotate(rot);
  g.scale(S, S);
  g.beginPath();
  g.roundRect(-0.49, -0.24, 0.98, 0.48, corner);
  g.shadowColor = '#3c241b70';
  g.shadowBlur = S * 0.1;
  g.shadowOffsetY = S * 0.06;
  g.fillStyle = '#4c3025';
  g.fill();
  g.shadowColor = 'transparent';

  const enamel = g.createLinearGradient(0, -0.22, 0, 0.22);
  enamel.addColorStop(0, paint.light);
  enamel.addColorStop(0.27, paint.body);
  enamel.addColorStop(0.78, paint.body);
  enamel.addColorStop(1, paint.edge);
  g.beginPath();
  g.roundRect(-0.47, -0.22, 0.94, 0.44, corner - 0.02);
  g.fillStyle = enamel;
  g.fill();
  g.strokeStyle = paint.light;
  g.lineWidth = 0.025;
  g.stroke();

  // Keep the direction visible on both sides of the upright lane number.
  for (const x of [-0.29, 0.29]) {
    g.save();
    g.translate(x, 0);
    g.beginPath();
    if (entry) {
      g.moveTo(0, -0.114);
      g.lineTo(0.101, 0);
      g.lineTo(0.045, 0);
      g.lineTo(0.045, 0.105);
      g.lineTo(-0.045, 0.105);
      g.lineTo(-0.045, 0);
      g.lineTo(-0.101, 0);
      g.closePath();
      g.fillStyle = '#fffbea';
      g.fill();
    } else {
      for (const y of [-0.104, 0.005]) {
        g.moveTo(-0.083, y);
        g.lineTo(0, y + 0.084);
        g.lineTo(0.083, y);
      }
      g.strokeStyle = '#fffbea';
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.lineWidth = 0.051;
      g.stroke();
    }
    g.restore();
  }
  g.restore();

  g.save();
  g.beginPath();
  g.arc(cx, cy, S * 0.152, 0, Math.PI * 2);
  g.fillStyle = paint.edge;
  g.fill();
  g.strokeStyle = '#fffae8';
  g.lineWidth = S * 0.033;
  g.stroke();
  g.fillStyle = '#fff';
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(number, cx, cy + S * 0.01);
  g.restore();
}
