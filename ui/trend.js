const trendState = new WeakMap();

function updateTrend(button, value) {
  const NS = "http://www.w3.org/2000/svg";
  let s = trendState.get(button);

  if (!s) {
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "trend");
    svg.setAttribute("viewBox", "0 0 160 34");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden","true");

    const gid = (button.id || "gauge") + "-grad";
    const defs = document.createElementNS(NS, "defs");
    const grad = document.createElementNS(NS, "linearGradient");
    grad.setAttribute("id", gid);
    grad.setAttribute("x1", "0"); grad.setAttribute("y1", "0");
    grad.setAttribute("x2", "0"); grad.setAttribute("y2", "1");
    [["0", ".35"], ["1", "0"]].forEach(([o, a]) => {
      const st = document.createElementNS(NS, "stop");
      st.setAttribute("offset", o);
      st.setAttribute("stop-color", "currentColor");
      st.setAttribute("stop-opacity", a);
      grad.appendChild(st);
    });
    defs.appendChild(grad);

    const area = document.createElementNS(NS, "path");
    area.setAttribute("fill", `url(#${gid})`);
    const line = document.createElementNS(NS, "polyline");
    line.setAttribute("fill", "none");
    line.setAttribute("stroke", "currentColor");
    line.setAttribute("stroke-width", "1.5");
    line.setAttribute("vector-effect", "non-scaling-stroke");
    const dot = document.createElementNS(NS, "circle");
    dot.setAttribute("r", "2");
    dot.setAttribute("fill", "currentColor");

    svg.append(defs, area, line, dot);
    button.appendChild(svg);
    s = { samples: [], area, line, dot };
    trendState.set(button, s);
  }

  const v = Number(value);
  if (value == null || value === "" || !Number.isFinite(v)) {
    s.samples.length = 0;
    s.area.setAttribute("d", "");
    s.line.removeAttribute("points");
    s.dot.setAttribute("opacity", "0");
    return;
  }

  s.samples.push(Math.max(0, Math.min(100, v)));
  if (s.samples.length > 36) s.samples.shift();

  const n = s.samples.length;
  const x = i => n === 1 ? 158 : 158 - ((n - 1 - i) * 158 / (n - 1));
  const y = p => 34 - (p / 100) * 34;

  const pts = s.samples.map((p, i) => `${x(i).toFixed(2)},${y(p).toFixed(2)}`).join(" ");
  s.line.setAttribute("points", pts);
  s.area.setAttribute("d", n > 1 ? `M${x(0)},34L${pts.split(" ").join("L")}L${x(n - 1)},34Z` : "");

  const last = s.samples[n - 1];
  s.dot.setAttribute("cx", x(n - 1).toFixed(2));
  s.dot.setAttribute("cy", y(last).toFixed(2));
  s.dot.setAttribute("opacity", "1");
}
