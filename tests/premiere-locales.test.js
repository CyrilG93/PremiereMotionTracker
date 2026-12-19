"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// Exercise the real bridge and timing code with simulated Premiere components.
const source = fs.readFileSync(require.resolve("../src/premiereBridge.js"), "utf8");
const window = { PMT_TRAJECTORY: require("../src/core/trajectory.js") };
vm.runInNewContext(source.replace("  root.PMT_PREMIERE = {", `
  waitForHostPaint = async () => {};
  getTargetMediaFrame = async () => ({width: 1920, height: 1080});
  root.api = {applyTrackingToItem, findSurfaceMotionParams, getTargetMotionGeometry,
    findCornerPinParams, resolveInsertedTransform};
  root.PMT_PREMIERE = {`), {window, setTimeout});
const api = window.api;
const id = "AE.ADBE Geometry2";
const center = {x: 0.5, y: 0.5};
const defaults = [center, center, true, 100, 100, 0, 0, 0, 100, false, 180, 0];
const spanish = "Punto de anclaje,Posición,,Altura de escala,Anchura de escala,Sesgar,Sesgar el eje,Rotación,Opacidad,,Ángulo de obturación,Muestreo".split(",");

function component(names, values = defaults, matchName = id, displayName = "") {
  const params = names.map((name, i) => ({displayName: name, getStartValue: () => ({value: values[i]})}));
  return {getMatchName: () => matchName, getDisplayName: () => displayName,
    getParamCount: () => params.length, getParam: i => params[i]};
}

test("Spanish PNG report writes all 112 Position keys and compensates for 50% Motion", async () => {
  const transform = component(spanish);
  const keys = [];
  Object.assign(transform.getParam(1), {
    createSetTimeVaryingAction: () => () => {},
    createKeyframe: value => ({value}),
    createAddKeyframeAction: key => () => keys.push(key)
  });
  const components = [component(["Anchura de escala", "Escala"], [20, 50], "", "Movimiento")];
  const chain = {getComponentCount: () => components.length, getComponentAtIndex: i => components[i],
    createInsertComponentAction: (effect, index) => () => components.splice(index, 0, effect)};
  const item = {getComponentChain: () => chain, getInPoint: () => ({seconds: 0}), getOutPoint: () => ({seconds: 5})};
  const app = {VideoFilterFactory: {createComponent: () => transform}, TickTime: {createWithSeconds: t => t}};
  const project = {executeTransaction: callback => callback({addAction: action => action()})};
  const samples = Array.from({length: 112}, (_, i) => ({seconds: i / 25, dx: i / 1000, dy: 0}));
  await api.applyTrackingToItem({app, project, frameSize: {width: 1920, height: 1080}}, item, samples);
  assert.equal(keys.length, 112);
  assert.equal(keys[111].value.x, 0.722);
  assert.equal(keys[111].position, 4.44);
  const {params} = await api.findSurfaceMotionParams(transform);
  assert.equal(params.scale, transform.getParam(3));
  assert.equal(params.rotation, transform.getParam(7));
});

test("localized Motion reads position, anchor, scale and rotation with reordered labels", async () => {
  const motion = component(["Rotación", "Punto de anclaje", "Escala", "Posición"], [30, center, 55, {x: 10, y: 15}], "AE.ADBE Motion");
  const item = {getComponentChain: () => ({getComponentCount: () => 1, getComponentAtIndex: () => motion})};
  const frameSize = {width: 200, height: 100};
  const g = await api.getTargetMotionGeometry({frameSize}, item, {}, frameSize);
  assert.deepEqual([g.position.x, g.position.y, g.anchor.x, g.anchor.y, g.scale.x, g.rotation], [10, 15, 100, 50, 55, 30]);
});

for (const labels of ["Position|Hauteur d’échelle|Rotation", "Posición|Altura de escala|Rotación",
  "Position|Skalierung|Drehung", "Posição|Escala|Rotação", "Posizione|Scala|Rotazione",
  "位置|スケール|回転", "位置|缩放|旋转", "위치|비율 조정|회전", "Положение|Масштаб|Поворот"]) {
  test("Transform recognizes " + labels, async () => {
    const [position, scale, rotation] = labels.split("|");
    const effect = component(["Scale Width", rotation, position, scale]);
    const {params} = await api.findSurfaceMotionParams(effect);
    assert.equal(params.position, effect.getParam(2));
    assert.equal(params.scale, effect.getParam(3));
    assert.equal(params.rotation, effect.getParam(1));
  });
}

test("unknown labels require a matching Transform layout and unambiguous effect", async () => {
  const names = defaults.map((_, i) => "未知" + i);
  const effect = component(names);
  const {params} = await api.findSurfaceMotionParams(effect);
  assert.equal(params.position, effect.getParam(1));
  assert.equal(params.scale, effect.getParam(3));
  assert.equal(params.rotation, effect.getParam(7));
  const wrong = component(names, defaults, "other");
  for (const invalid of [wrong, component(names.slice(1)), component(names, defaults.map((v, i) => i === 7 ? 100 : v)),
    component(names.map((v, i) => i === 3 ? "Scale Width" : v)), component(["Position", "Position"])]) {
    assert.equal((await api.findSurfaceMotionParams(invalid)).params.position, null);
  }
  const chain = {getComponentCount: () => 1, getComponentAtIndex: () => wrong};
  assert.equal(await api.resolveInsertedTransform(chain, 0, id), null);
});

test("a displaced insertion must be unique and unrelated controls cannot stand in for switches", async () => {
  const effects = [component(["Position"], defaults, "AE.ADBE Motion"), component(spanish), component(spanish)];
  const chain = {getComponentCount: () => effects.length, getComponentAtIndex: i => effects[i]};
  assert.equal(await api.resolveInsertedTransform(chain, 0, id), null);
  assert.equal(await api.resolveInsertedTransform(chain, 2, id), effects[2]);
  effects.pop();
  assert.equal(await api.resolveInsertedTransform(chain, 0, id), effects[1]);
  const sliders = component(defaults.map(() => ""), defaults.map(v => typeof v === "boolean" ? Number(v) : v));
  assert.equal((await api.findSurfaceMotionParams(sliders)).params.position, null);
});

test("Corner Pin uses clockwise geometry with unknown names and rejects ambiguous points", async () => {
  const points = [{x: 1, y: 1}, {x: 0, y: 0}, {x: 0, y: 1}, {x: 1, y: 0}];
  const effect = component(["a", "b", "c", "d"], points);
  const {params} = await api.findCornerPinParams(effect, {});
  assert.deepEqual(Array.from(params, p => p.displayName), ["b", "d", "a", "c"]);
  points[0] = points[1];
  await assert.rejects(api.findCornerPinParams(effect, {}), /ambigus/);
});
