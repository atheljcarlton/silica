import {chips,portName} from './hardware.js'
import {boardFor,simulate,checkLatch} from './board.js'
import {layout,rc} from './interconnect.js'
const alias = (n) => {
  var t;
  return ((t = chips[n]) == null ? void 0 : t.id) ?? n;
}, span = (n) => {
  const t = n.match(/\[(\d+)(?:\.\.(\d+))?\]/);
  return t ? [+t[1], +(t[2] ?? t[1])] : [0, null];
}, memories = new Set(["Screen", "ROM32K", "RAM16K", "RAM4K", "RAM512", "RAM64", "RAM8", "Keyboard"]), defaultProgram = [0, 64528, 1, 59344, 0, 58120, 16384, 58120, 0, 60039];
export function initialState(n = defaultProgram) {
  return { bits: {}, memory: new Map(), cycles: 0, program: n };
}
function getBoard(n, t) {
  var i;
  const e = chips[alias(n)];
  return e ? (i = t[e.id]) != null && i.parts ? t[e.id] : boardFor(e, true) : null;
}
export function inventory(n, t = "Computer") {
  const e = {}, i = new Set();
  function r(o) {
    var d;
    if (o = alias(o), e[o]) return e[o];
    if (i.has(o)) return 0;
    i.add(o);
    const c = getBoard(o, n), h = ((d = c == null ? void 0 : c.parts) == null ? void 0 : d.reduce((p, m) => p + (/MOS$/.test(m.type) ? 1 : r(m.type)), 0)) || 0;
    return i.delete(o), e[o] = h, h;
  }
  return { total: r(t), cells: e };
}
export function buildFabric(boards, path, state = initialState()) {
  const root = path[0].name, targets = path.slice(1).map((et) => et.instance), gates = [], dffs = [], arrays = [], nodes = [], sources = [], problems = new Set(), cache = new Map(), visited = new Set();
  let view, inspected, selectedDff;
  const line = (et = 0) => {
    const L = { id: nodes.length, v: et, parent: null, arrival: 0 };
    return nodes.push(L), L;
  }, base = (et) => {
    for (; et.parent; ) et = et.parent;
    return et;
  }, union = (et, L) => {
    et = base(et), L = base(L), et !== L && (L.parent = et);
  }, lines = (et) => Array.from({ length: et }, () => line()), word = (et) => (et == null ? void 0 : et.reduce((L, Z, at) => L | base(Z).v << at, 0)) ?? 0, set = (et, L) => et == null ? void 0 : et.forEach((Z, at) => base(
  Z).v = L >>> at & 1), lookup = (et) => {
    const L = alias(et);
    return cache.has(L) || cache.set(L, getBoard(L, boards)), cache.get(L);
  }, nandBoard = lookup("Nand"), nandDie = layout(chips.Nand, nandBoard), truth = [0, 1, 2, 3].map((et) => simulate(chips.Nand, nandBoard, { a: et >> 1, b: et & 1 }, nandDie).out);
  (truth.join("") !== "1110" || nandDie.issues.length) && problems.add("Check the NAND layout");
  try {
    checkLatch(lookup("DFF")).ok || problems.add("Check DFF feedback");
  } catch {
    problems.add("Check DFF feedback");
  }
  const delay = 1 + nandDie.wires.reduce((et, L) => et + rc(L.layer, L.length, L.vias.length).capacitance, 0) * 4, makePorts = (et) => Object.fromEntries(Object.entries({ ...et.ins, ...et.outs }).map(([L, Z]) => [L, lines(
  Z)]));
  function flatten(type, port, pathStr, depth, ram) {
    var G, It, zt;
    const name = alias(type), $ = chips[name];
    if (!$ || !$.ins) {
      problems.add("Missing cell " + name);
      return;
    }
    if (nodes.length > 26e4 || visited.has(name)) throw Error("Check recursive part use in " + name);
    const isTarget = depth === targets.length, board = lookup(name);
    if (isTarget && (view = port, inspected = board), name === "Nand") {
      gates.push({ a: port.a[0], b: port.b[0], out: port.out[0] });
      return;
    }
    if (name === "DFF") {
      const entry = { key: pathStr, ram: ram, port: port };
      dffs.push(entry), depth >= 0 && (selectedDff = { ...entry, target: targets[depth] });
      return;
    }
    if (memories.has(name)) {
      const entry = name === "Keyboard" ? 1 : 2 ** $.ins.address;
      if (!ram) {
        if (!state.memory.has(pathStr)) {
          const part = new Uint16Array(entry);
          name === "ROM32K" && part.set(state.program.slice(0, entry)), state.memory.set(pathStr, part);
        }
        ram = { data: state.memory.get(pathStr), offset: 0, size: entry, readonly: name === "ROM32K" || name === "Keyboard" };
      }
      if (depth < 0 || !((G = board == null ? void 0 : board.parts) != null && G.length)) {
        arrays.push({ ram: ram, port: port, key: pathStr });
        return;
      }
    }
    if (!((It = board == null ? void 0 : board.parts) != null && It.length)) {
      problems.add(name + " has no parts");
      return;
    }
    visited.add(name);
    const signals = { ...port }, children = [], banks = board.parts.filter((entry) => memories.has(entry.type) || entry.type === "Register");
    let bankIndex = 0;
    for (const [entry, part] of board.parts.entries()) {
      const Ct = chips[part.type];
      if (!Ct) {
        problems.add("Unknown part " + part.type);
        continue;
      }
      const ports = makePorts(Ct);
      for (const { pin: pinKey, net: signal } of part.pins) {
        if (!signal) {
          problems.add("Finish " + name + " wiring");
          continue;
        }
        const dest = ports[portName(pinKey)], src = portName(signal);
        if (!dest) {
          problems.add("Unknown " + pinKey + " in " + name);
          continue;
        }
        const [start, end] = span(pinKey), [low, high] = span(signal), width = (end ?? dest.length - 1) - start + 1;
        if (src === "true" || src === "false") {
          for (let k = 0; k < width; k++) dest[start + k] && sources.push([dest[start + k], +(src === "true")]);
          continue;
        }
        const bus = signals[src] ?? (signals[src] = []);
        for (let k = 0; k < width; k++) {
          if (!dest[start + k] || low + k > (high ?? 15)) continue;
          const index = low + k;
          bus[index] ?? (bus[index] = line()), union(dest[start + k], bus[index]);
        }
        signal !== src && (signals[signal] = bus.slice(low, (high ?? low) + 1));
      }
      const active = depth >= 0 && part.id === targets[depth];
      let ptr = ram;
      if (ram && memories.has(name) && banks.includes(part)) {
        const pinKey = ram.size / banks.length;
        ptr = { ...ram, offset: ram.offset + bankIndex++ * pinKey, size: pinKey };
      }
      if (ram && name === "Register" && part.type === "Bit") {
        const pinKey = span(((zt = part.pins.find((signal) => signal.pin === "out")) == null ? void 0 : zt.net) || "")[0];
        ptr = { ...ram, bit: pinKey };
      }
      children.push({ p: part, ports: ports, active: active, ptr: ptr });
    }
    isTarget && (view = signals);
    for (const { p: entry, ports: part, active: Ct, ptr: ports } of children) flatten(entry.type, part, pathStr + "/" + entry.id, Ct ? depth + 1 : -1, ports);
    visited.delete(name);
  }
  const top = makePorts(chips[root]);
  flatten(root, top, root, 0, null), !view && selectedDff && (view = selectedDff.port);
  const inputs = {};
  for (const et of gates) et.a = base(et.a), et.b = base(et.b), et.out = base(et.out);
  function stored({ key: et, ram: L }) {
    return L ? L.data[L.offset] >> L.bit & 1 : state.bits[et] || 0;
  }
  function settle() {
    for (const [L, Z] of sources) base(L).v = Z;
    for (const [L, Z] of Object.entries(inputs)) set(top[L], Z);
    for (const L of dffs) set(L.port.out, stored(L));
    let et = false;
    for (let L = 0; L < 150; L++) {
      let Z = 0;
      for (const { ram: at, port: lt } of arrays) {
        const rt = at.data[at.offset + word(lt.address)] || 0;
        word(lt.out) !== rt && (set(lt.out, rt), Z++);
      }
      for (const at of gates) {
        const lt = Number(truth[2 * at.a.v + at.b.v]) || 0;
        at.out.v !== lt && (at.out.v = lt, at.out.arrival = L * delay, Z++);
      }
      if (!Z) {
        et = true;
        break;
      }
    }
    et || problems.add("Combinational loop did not settle");
  }
  function tick() {
    settle();
    for (const { ram: et, port: L } of arrays) !et.readonly && word(L.load) && (et.data[et.offset + word(L.address)] = word(L.in));
    for (const et of dffs) {
      const L = word(et.port.in), { ram: Z, key: at } = et;
      Z ? Z.readonly || (Z.data[Z.offset] = Z.data[Z.offset] & ~(1 << Z.bit) | L << Z.bit) : state.bits[at] = L;
    }
    state.cycles++;
  }
  function read() {
    settle();
    const et = Object.fromEntries(Object.entries(view || {}).map(([L, Z]) => [L, word(Z)]));
    if (selectedDff) {
      const L = word(selectedDff.port.in), Z = stored(selectedDff), at = { in: L, clk: 0, out: Z, qb: 1 - Z, m: L, mb: 1 - L };
      for (let lt = 0; lt < 12; lt++) for (const rt of lookup("DFF").parts) {
        const $ = Object.fromEntries(rt.pins.map((xt) => [xt.pin, xt.net]));
        at[$.out] = +!(at[$.a] && at[$.b]);
      }
      if (selectedDff.target) {
        const lt = lookup("DFF").parts.find((rt) => rt.id === selectedDff.target);
        if (lt) for (const rt of lt.pins) et[rt.pin] = at[rt.net];
      } else Object.assign(et, at);
    }
    return { signals: et, cycles: state.cycles, problems: [...problems], gates: gates.length, words: state.memory };
  }
  return { read: read, tick: tick, inputs: inputs, top: top, state: state, word: word, problems: problems, inspected: inspected };
}
