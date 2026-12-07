// Tests de la app sin navegador:  node tests/run-tests.js
// - Protocolo PACEEX con tramas reales (de github.com/patman15/aiobmsble)
// - Datos separados por batería y migración del historial antiguo
const fs = require("fs"), vm = require("vm"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const js = html.match(/<script>([\s\S]*)<\/script>/)[1];

function makeApp(initial = {}) {
  const m = new Map(Object.entries(initial));
  const ls = {
    getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k), key: i => [...m.keys()][i], get length() { return m.size; },
  };
  const el = () => ({
    classList: { add() {}, remove() {}, toggle() {}, contains: () => true }, style: { setProperty() {} },
    setAttribute() {}, addEventListener() {}, checked: true, value: "auto", textContent: "", innerHTML: "",
  });
  const ctx = {
    document: { getElementById: el, querySelectorAll: () => [], addEventListener() {}, visibilityState: "visible", body: { dataset: {} } },
    localStorage: ls, navigator: {}, location: { protocol: "file:" }, console, TextEncoder, TextDecoder,
    setTimeout, clearTimeout, setInterval, clearInterval, Uint8Array, Promise,
  };
  ctx.window = ctx; ctx.window.scrollTo = () => {};
  vm.createContext(ctx);
  vm.runInContext(js + `;globalThis.T={pxCmd,PX,pxExtract,pxParsePack,pxParseCells,
    get batId(){return batId}, get days(){return days}, get health(){return health}, get levels(){return levels},
    get warnLimits(){return warnLimits}, get alarmLog(){return alarmLog}, get warnState(){return warnState},
    logKeys, selectBattery, batteries, load, store, snapBattery, checkChargeTarget, loadLevels,
    setLevels(v){ levels = v; }};`, ctx);
  return { T: ctx.T, m };
}

let fails = 0;
const ok = (name, c) => { console.log((c ? "OK   " : "FAIL ") + name); if (!c) fails++; };
const H = s => new Uint8Array(s.match(/../g).map(h => parseInt(h, 16)));
const hx = a => Buffer.from(a).toString("hex");

// ---------- Protocolo PACEEX ----------
{
  const { T } = makeApp();
  ok("cmd SYS", hx(T.pxCmd(T.PX.SYS)) === "9a00000a00000000195" + "19d");
  ok("cmd PACK", hx(T.pxCmd(T.PX.PACK, [1, 1])) === "9a00000a01000002010" + "11b9c9d");
  ok("cmd CELL", hx(T.pxCmd(T.PX.CELL, [1, 1])) === "9a00000a02000002010" + "1289c9d");
  ok("cmd BAL", hx(T.pxCmd(T.PX.BAL, [1, 1])) === "9a00000a03000002010" + "1f99d9d");
  const PACK = H("9a00000a0100002b02fe8014b61cff271027104a6400ef0000000000000000" + "14d70000030b8e010b890b930b9c0a0cf0100cec" + "a4b49d");
  const CELL = H("9a00000a020000440214b6100cee0b890cec0b8b0cee0b8e0cef0b8b0cef0000" +
    "0cee00000cef00000cef00000cef00000cf000000cef00000cee00000cee0000" + "0cef00000cee00000cec0000" + "32a19d");
  const feed = frame => {   // trozos de 20 bytes, como llegan por Bluetooth, con basura delante
    let rx = new Uint8Array([1, 2]), out = null;
    for (let o = 0; o < frame.length; o += 20) {
      const c = frame.slice(o, o + 20), n = new Uint8Array(rx.length + c.length); n.set(rx); n.set(c, rx.length); rx = n;
      const [f, rest] = T.pxExtract(rx); rx = rest; if (f) out = f;
    }
    return out;
  };
  const p = feed(PACK), c = feed(CELL);
  ok("trama pack reconstruida y CRC", !!p);
  ok("trama celdas reconstruida y CRC", !!c);
  const r = T.pxParsePack(p); T.pxParseCells(c, r);
  ok("corriente -3.84 A", r.current === -3.84);
  ok("voltaje 53.02 V", r.voltage === 53.02);
  ok("restante 74.23 Ah", r.remainAh === 74.23);
  ok("SOC 74 / SOH 100 / ciclos 239", r.soc === 74 && r.soh === 100 && r.cycles === 239);
  ok("16 celdas", r.cells.length === 16 && r.cells[0] === 3.31 && r.cells[15] === 3.308);
  ok("temperaturas", JSON.stringify(r.temps.map(t => +t.toFixed(1))) === "[22.2,22.4,22.7,22.4]");
  const bad = PACK.slice(); bad[20] ^= 0xff;
  ok("trama corrupta rechazada", feed(bad) === null);
}

// ---------- Varias baterías ----------
{
  const ID = "AA:BB:CC:DD:0A:28", ID2 = "11:22:33:44:55:66";
  const { T, m } = makeApp({
    "bi-device": JSON.stringify({ id: ID, name: "PC-0A28" }),
    "bi-energy": JSON.stringify({ day: "2000-01-01", inWh: 5000, outWh: 3000 }),
    "bi-days": JSON.stringify([{ day: "2026-11-06", inWh: 4100, outWh: 3900 }]),
    "bi-health": JSON.stringify([{ day: "2026-11-06", soh: 99, cycles: 240 }]),
    "bi-log-2026-11-06": JSON.stringify({ day: "2026-11-06", p: [1], s: [50] }),
    "bi-proto": JSON.stringify("paceex"),
    "bi-levels": JSON.stringify({ full: 97, low: 20 }),
  });
  ok("batería actual = la guardada", T.batId === ID);
  ok("lista de baterías tiene PC-0A28", T.batteries().length === 1 && T.batteries()[0].name === "PC-0A28");
  ok("clave antigua movida (bi-days@id)", m.has("bi-days@" + ID) && !m.has("bi-days"));
  ok("historial de días conservado", T.days.some(d => d.day === "2026-11-06" && d.inWh === 4100));
  ok("día anterior archivado en el resumen", T.days.some(d => d.day === "2000-01-01" && d.inWh === 5000));
  ok("salud conservada", T.health.length === 1 && T.health[0].soh === 99);
  ok("detalle de un día conservado", T.logKeys().includes("2026-11-06") && m.has("bi-log-2026-11-06@" + ID));
  ok("protocolo por batería", T.load("bi-proto") === "paceex");
  ok("ajustes comunes", m.has("bi-levels") && T.levels.full === 97);
  T.selectBattery(ID2, "PC-1234");
  ok("batería nueva sin historial", T.days.length === 0 && T.health.length === 0 && T.logKeys().length === 0);
  T.store("bi-days", [{ day: "2026-12-07", inWh: 1, outWh: 2 }]);
  ok("batería nueva guarda aparte", m.has("bi-days@" + ID2));
  T.selectBattery(ID, "PC-0A28");
  ok("volver a la primera recupera su historial", T.days.some(d => d.inWh === 4100) && T.health[0].soh === 99);
  ok("migración una sola vez", m.get("bi-migrated") === "true");

  // Umbrales por batería: la que no tiene propios usa los comunes de antes (full 97).
  ok("umbral común heredado", T.levels.full === 97);
  T.selectBattery(ID2, "PC-1234");
  T.store("bi-levels", { full: 90, low: 30 });
  T.selectBattery(ID, "PC-0A28");
  ok("la primera conserva su umbral", T.levels.full === 97 && T.levels.low === 20);
  T.selectBattery(ID2, "PC-1234");
  ok("la segunda tiene el suyo", T.levels.full === 90 && T.levels.low === 30);
  T.selectBattery("99:99:99:99:99:99", "PC-9999");
  ok("una tercera nueva hereda los comunes", T.levels.full === 97);
  ok("límites de alarma por defecto", T.warnLimits.temp === 45 && T.warnLimits.delta === 200);

  // Última lectura guardada en la lista de baterías.
  T.selectBattery(ID, "PC-0A28");
  T.snapBattery({ soc: 55.4, voltage: 26.351 });
  const snap = T.batteries().find(b => b.id === ID).snap;
  ok("última lectura guardada", snap && snap.soc === 55 && snap.v === 26.35);

  // Aviso de carga (solo de la batería que lo activa).
  ok("aviso de carga apagado por defecto", T.levels.chargeOn === false && T.levels.chargeTo === 80);
  const n0 = T.alarmLog.length;
  T.checkChargeTarget({ soc: 85, current: 5 });
  ok("apagado no avisa", T.alarmLog.length === n0);
  T.setLevels(Object.assign({}, T.levels, { chargeOn: true, chargeTo: 80 }));
  T.checkChargeTarget({ soc: 79, current: 5 });
  ok("por debajo no avisa", T.alarmLog.length === n0);
  T.checkChargeTarget({ soc: 80, current: 5 });
  ok("al llegar al 80 % cargando avisa", T.alarmLog.length === n0 + 1 && /80 %/.test(T.alarmLog[T.alarmLog.length - 1].m));
  T.checkChargeTarget({ soc: 82, current: 5 });
  ok("no repite", T.alarmLog.length === n0 + 1);
  T.checkChargeTarget({ soc: 78, current: -3 });
  ok("bajar 2 puntos no rearma", T.warnState.chargeTo === true);
  T.checkChargeTarget({ soc: 76, current: -3 });
  ok("bajar 4 puntos rearma", T.warnState.chargeTo === false);
  T.checkChargeTarget({ soc: 90, current: 0 });
  ok("sin cargar no avisa", T.alarmLog.length === n0 + 1);
  T.checkChargeTarget({ soc: 81, current: 4 });
  ok("vuelve a avisar en la siguiente carga", T.alarmLog.length === n0 + 2);
  T.store("bi-levels", T.levels);
  T.selectBattery(ID2, "PC-1234");
  ok("otra batería no hereda el aviso", T.levels.chargeOn === false);
}

console.log(fails ? `\n${fails} FALLO(S)` : "\nTodo OK");
process.exitCode = fails ? 1 : 0;
