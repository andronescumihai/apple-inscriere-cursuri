const COLORS = { baseline: "#a3333d", optimized: "#2f5d50" };
const LABELS = { baseline: "înainte (fără indexuri, fără WAL)", optimized: "după (indexuri + WAL)" };

function panel({ title, x, y, width, height, results, metric, unit }) {
  const series = Object.entries(results);
  const connections = [...new Set(series.flatMap(([, levels]) => levels.map((level) => level.connections)))].sort((a, b) => a - b);
  const maxValue = Math.max(1, ...series.flatMap(([, levels]) => levels.map((level) => level[metric])));
  const px = (index) => x + 50 + (index / Math.max(1, connections.length - 1)) * (width - 70);
  const py = (value) => y + height - 30 - (value / maxValue) * (height - 60);
  const parts = [`<text x="${x}" y="${y + 14}" font-weight="700">${title}</text>`];
  for (let step = 0; step <= 4; step += 1) {
    const value = Math.round((maxValue / 4) * step);
    parts.push(`<line x1="${x + 50}" x2="${x + width - 20}" y1="${py(value)}" y2="${py(value)}" stroke="#d6dbd3"/>`);
    parts.push(`<text x="${x + 44}" y="${py(value) + 4}" text-anchor="end" font-size="11" fill="#5c6475">${value}</text>`);
  }
  connections.forEach((value, index) => parts.push(`<text x="${px(index)}" y="${y + height - 10}" text-anchor="middle" font-size="11" fill="#5c6475">${value}</text>`));
  for (const [variant, levels] of series) {
    const points = levels.map((level) => `${px(connections.indexOf(level.connections))},${py(level[metric])}`).join(" ");
    parts.push(`<polyline points="${points}" fill="none" stroke="${COLORS[variant] ?? "#1d2433"}" stroke-width="2.5"/>`);
    for (const level of levels) parts.push(`<circle cx="${px(connections.indexOf(level.connections))}" cy="${py(level[metric])}" r="3.5" fill="${COLORS[variant] ?? "#1d2433"}"/>`);
  }
  parts.push(`<text x="${x + width - 20}" y="${y + 14}" text-anchor="end" font-size="11" fill="#5c6475">${unit}, pe axa X: conexiuni simultane</text>`);
  return parts.join("\n");
}

export function renderChart(results) {
  const width = 980;
  const panels = [
    ["Throughput", "throughput", "req/s"],
    ["Latență p50", "p50", "ms"],
    ["Latență p95", "p95", "ms"],
    ["Rata erorilor", "errorRate", "%"],
  ];
  const body = panels.map(([title, metric, unit], index) => panel({
    title, metric, unit, results,
    x: (index % 2) * (width / 2) + 10, y: Math.floor(index / 2) * 260 + 50, width: width / 2 - 20, height: 240,
  })).join("\n");
  const legend = Object.keys(results).map((variant, index) =>
    `<rect x="${10 + index * 330}" y="14" width="14" height="14" fill="${COLORS[variant] ?? "#1d2433"}"/><text x="${30 + index * 330}" y="26">${LABELS[variant] ?? variant}</text>`).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="580" viewBox="0 0 ${width} 580" font-family="system-ui, sans-serif" font-size="13" fill="#1d2433">
<rect width="100%" height="100%" fill="#ffffff"/>
${legend}
${body}
</svg>
`;
}
