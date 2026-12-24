const SVG = 'http://www.w3.org/2000/svg';

export function svgPath(className) {
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('class', className);
  path.setAttribute('pathLength', '1');
  return path;
}

export function svgPen() {
  const svg = document.createElementNS(SVG, 'svg');
  const paths = [svgPath('halo'), svgPath('pen')];
  svg.append(...paths);
  return { svg, draw: (d) => paths.forEach((p) => p.setAttribute('d', d)) };
}

const f = (n) => n.toFixed(1);

/** One pen stroke around w x h that starts at the upper right, wobbles a little and overshoots its start. */
export function loop(w, h, seed) {
  const steps = 14;
  const points = [];
  for (let i = 0; i <= steps + 1; i += 1) {
    const angle = -0.9 + (i / steps) * Math.PI * 2;
    const wobble = 1 + 0.035 * Math.sin(i * 2.1 + seed * 1.7) + (i > steps - 1 ? 0.03 : 0);
    points.push([w / 2 + (w / 2) * wobble * Math.cos(angle), h / 2 + (h / 2) * wobble * Math.sin(angle)]);
  }
  return smooth(points);
}

export function underline(w, h) {
  const y = h - 6;
  return `M2 ${f(y)}C${f(w * 0.2)} ${f(y - 3)} ${f(w * 0.5)} ${f(y - 4)} ${f(w - 2)} ${f(y - 2)}M${f(w * 0.13)} ${f(y + 3)}c${f(w * 0.23)} 2 ${f(w * 0.47)} -2 ${f(w * 0.72)} -1`;
}

export function smooth(points) {
  if (points.length < 3) return `M${points.map((p) => p.map(f).join(' ')).join('L')}`;
  let d = `M${f(points[0][0])} ${f(points[0][1])}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    d += `Q${f(x)} ${f(y)} ${f((x + nx) / 2)} ${f((y + ny) / 2)}`;
  }
  const last = points[points.length - 1];
  return `${d}L${f(last[0])} ${f(last[1])}`;
}
