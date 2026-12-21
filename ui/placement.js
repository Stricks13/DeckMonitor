window.findSpace = function(items, w, h) {
  var step = 0.02, margin = 0.015;
  var maxW = w, maxH = h;
  var minScale = 0.65;
  var visible = [];
  for (var k in items) {
    if (!items[k].hidden) visible.push(items[k]);
  }

  function overlap(r, v) {
    var ox = Math.max(0, Math.min(r.x + r.w, v.x + v.w) - Math.max(r.x, v.x));
    var oy = Math.max(0, Math.min(r.y + r.h, v.y + v.h) - Math.max(r.y, v.y));
    return ox * oy;
  }

  function totalOverlap(r) {
    var s = 0;
    for (var i = 0; i < visible.length; i++) s += overlap(r, visible[i]);
    return s;
  }

  var bestZero = null, bestMin = null, bestMinVal = Infinity;
  var scales = [];
  for (var sc = 1; sc >= minScale - 0.001; sc -= step) {
    scales.push(Math.round(sc * 1000) / 1000);
  }

  for (var si = 0; si < scales.length; si++) {
    var sw = Math.round(maxW * scales[si] * 100) / 100;
    var sh = Math.round(maxH * scales[si] * 100) / 100;
    for (var x = margin; x + sw <= 1 - margin + 0.001; x += step) {
      for (var y = margin; y + sh <= 1 - margin + 0.001; y += step) {
        var rx = Math.round(x * 1000) / 1000;
        var ry = Math.round(y * 1000) / 1000;
        var cand = { x: rx, y: ry, w: sw, h: sh };
        if(items.settings && overlap(cand,items.settings)) continue;
        var ov = totalOverlap(cand);
        if (ov === 0) {
          bestZero = { x: rx, y: ry, w: sw, h: sh, hidden: false };
          break;
        }
        if (ov < bestMinVal) {
          bestMinVal = ov;
          bestMin = { x: rx, y: ry, w: sw, h: sh, hidden: false };
        }
      }
      if (bestZero) break;
    }
    if (bestZero) break;
  }

  return bestZero || bestMin || { x: margin, y: margin, w: maxW * minScale, h: maxH * minScale, hidden: false };
};