const DISP_SIZE = 160;

function createDisplacementField() {
  return new Float32Array(DISP_SIZE * DISP_SIZE * 2);
}

function addPush(field, cx, cy, vx, vy, radius, strength) {
  const r = Math.max(1, radius * DISP_SIZE);
  const cxg = cx * DISP_SIZE;
  const cyg = cy * DISP_SIZE;
  const minX = Math.max(0, Math.floor(cxg - r));
  const maxX = Math.min(DISP_SIZE - 1, Math.ceil(cxg + r));
  const minY = Math.max(0, Math.floor(cyg - r));
  const maxY = Math.min(DISP_SIZE - 1, Math.ceil(cyg + r));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cxg;
      const dy = y - cyg;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > r) continue;
      const falloff = Math.pow(1 - dist / r, 2);
      const idx = (y * DISP_SIZE + x) * 2;
      field[idx] += vx * strength * falloff;
      field[idx + 1] += vy * strength * falloff;
    }
  }
}

function addRadialPush(field, cx, cy, radius, strength, sign) {
  const r = Math.max(1, radius * DISP_SIZE);
  const cxg = cx * DISP_SIZE;
  const cyg = cy * DISP_SIZE;
  const minX = Math.max(0, Math.floor(cxg - r));
  const maxX = Math.min(DISP_SIZE - 1, Math.ceil(cxg + r));
  const minY = Math.max(0, Math.floor(cyg - r));
  const maxY = Math.min(DISP_SIZE - 1, Math.ceil(cyg + r));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cxg;
      const dy = y - cyg;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > r || dist < 0.0001) continue;
      const falloff = Math.pow(1 - dist / r, 2);
      const nx = dx / dist;
      const ny = dy / dist;
      const idx = (y * DISP_SIZE + x) * 2;
      field[idx] += -nx * sign * strength * falloff;
      field[idx + 1] += -ny * sign * strength * falloff;
    }
  }
}

function fieldToImageData(field) {
  const data = new Uint8ClampedArray(DISP_SIZE * DISP_SIZE * 4);
  for (let i = 0; i < DISP_SIZE * DISP_SIZE; i++) {
    const dx = field[i * 2];
    const dy = field[i * 2 + 1];
    data[i * 4] = (dx * 0.5 + 0.5) * 255;
    data[i * 4 + 1] = (dy * 0.5 + 0.5) * 255;
    data[i * 4 + 2] = 128;
    data[i * 4 + 3] = 255;
  }
  return new ImageData(data, DISP_SIZE, DISP_SIZE);
}

function isFieldEmpty(field) {
  for (let i = 0; i < field.length; i++) {
    if (field[i] !== 0) return false;
  }
  return true;
}
