import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function loadQueenScrollLogic() {
  const htmlPath = path.resolve(process.cwd(), 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match && match[1], 'Inline script should exist in index.html');

  const sandbox: Record<string, unknown> = {
    Math,
    Boolean,
    Number,
    String,
    Array,
    Object,
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(match[1], sandbox);
  assert.ok(sandbox.QueenScrollLogic, 'QueenScrollLogic should be exposed on globalThis');
  return sandbox.QueenScrollLogic as {
    evalStage1Pick: (id: string, collected: string[]) => {
      ok: boolean;
      alreadyCollected: boolean;
      completed: boolean;
      collectedIds: string[];
      message: string;
    };
    computeScratchRatio: (data: Uint8ClampedArray, totalPixels: number, step: number) => number;
    rectsOverlap: (
      a: { x: number; y: number; w: number; h: number },
      b: { x: number; y: number; w: number; h: number },
      margin?: number
    ) => boolean;
    computeSafeDodgePos: (
      boxW: number,
      boxH: number,
      dodgeW: number,
      dodgeH: number,
      safeRect: { x: number; y: number; w: number; h: number },
      currentPos: { x: number; y: number },
      randFn?: () => number
    ) => { x: number; y: number };
    evalTimingStop: (pos: number, min?: number, max?: number) => { hit: boolean; message: string };
    checkMemoryPair: (
      a: { uid: number; pairId: string },
      b: { uid: number; pairId: string }
    ) => boolean;
    evalWordScramble: (letters: string[]) => { complete: boolean; valid: boolean; word: string };
    evalCipherStep: (
      selected: string[],
      nextToken: string
    ) => { ok: boolean; completed: boolean; nextSelected: string[] };
    evalTorchStep: (
      lit: string[],
      tappedId: string
    ) => { ok: boolean; alreadyLit: boolean; completed: boolean; nextLit: string[] };
  };
}

const logic = loadQueenScrollLogic();

test('Stage 1: rejects distractor and completes on 3 valid ingredients', () => {
  const bad = logic.evalStage1Pick('smoke', []);
  assert.equal(bad.ok, false);
  assert.equal(bad.message, 'لا طبعاً دي بتخنق الملكة!');
  assert.equal(bad.collectedIds.length, 0);

  const r1 = logic.evalStage1Pick('lentil', []);
  assert.equal(r1.ok, true);
  assert.equal(r1.completed, false);

  const r2 = logic.evalStage1Pick('kunafa', r1.collectedIds);
  assert.equal(r2.ok, true);
  assert.equal(r2.completed, false);

  const r3 = logic.evalStage1Pick('cake', r2.collectedIds);
  assert.equal(r3.ok, true);
  assert.equal(r3.completed, true);
  assert.equal(r3.collectedIds.length, 3);
});

test('Stage 2: scratch ratio accurately measures cleared pixels', () => {
  const pixels = 100;
  const rgba = new Uint8ClampedArray(pixels * 4);
  for (let i = 0; i < pixels; i++) {
    rgba[i * 4 + 3] = i < 60 ? 0 : 255;
  }
  const ratio = logic.computeScratchRatio(rgba, pixels, 1);
  assert.ok(Math.abs(ratio - 0.6) < 0.01);
});

test('Stage 3: dodging button stays strictly inside bounds and never overlaps safe button', () => {
  const boxW = 350;
  const boxH = 230;
  const dodgeW = 152;
  const dodgeH = 50;
  const safeRect = { x: 180, y: 162, w: 154, h: 52 };
  let cur = { x: 16, y: 18 };

  for (let i = 0; i < 100; i++) {
    const next = logic.computeSafeDodgePos(boxW, boxH, dodgeW, dodgeH, safeRect, cur);
    assert.ok(next.x >= 10 && next.x + dodgeW <= boxW - 10, `x out of bounds: ${next.x}`);
    assert.ok(next.y >= 10 && next.y + dodgeH <= boxH - 10, `y out of bounds: ${next.y}`);
    const overlaps = logic.rectsOverlap(
      { x: next.x, y: next.y, w: dodgeW, h: dodgeH },
      safeRect,
      10
    );
    assert.equal(overlaps, false, 'Dodging button must never overlap safe button');
    cur = next;
  }
});

test('Stage 4: timing bar detects golden zone hits and misses', () => {
  assert.equal(logic.evalTimingStop(50, 38, 62).hit, true);
  assert.equal(logic.evalTimingStop(38, 38, 62).hit, true);
  assert.equal(logic.evalTimingStop(20, 38, 62).hit, false);
  assert.equal(logic.evalTimingStop(80, 38, 62).hit, false);
});

test('Stage 5: memory pair matcher prevents self-match and validates pairs', () => {
  assert.equal(logic.checkMemoryPair({ uid: 0, pairId: 'brush' }, { uid: 0, pairId: 'brush' }), false);
  assert.equal(logic.checkMemoryPair({ uid: 0, pairId: 'brush' }, { uid: 1, pairId: 'brush' }), true);
  assert.equal(logic.checkMemoryPair({ uid: 0, pairId: 'brush' }, { uid: 2, pairId: 'days' }), false);
});

test('Stage 6: word scramble validates "اتلم" strictly', () => {
  assert.equal(logic.evalWordScramble(['م', 'ت', 'ل', 'ا']).valid, false);
  assert.equal(logic.evalWordScramble(['ا', 'ت', 'ل', 'م']).valid, true);
});

test('Stage 7: hieroglyph cipher validates exact word order', () => {
  const s1 = logic.evalCipherStep([], 'بيتساب 💛');
  assert.equal(s1.ok, false);

  const c1 = logic.evalCipherStep([], 'القلب');
  assert.equal(c1.ok, true);
  const c2 = logic.evalCipherStep(c1.nextSelected, 'بس اللي');
  assert.equal(c2.ok, true);
  const c3 = logic.evalCipherStep(c2.nextSelected, 'بيتساب 💛');
  assert.equal(c3.ok, true);
  assert.equal(c3.completed, true);
});

test('Stage 9: torch sequence enforces 1-2-3-4 mummification order and resets on error', () => {
  const bad = logic.evalTorchStep([], 'heart');
  assert.equal(bad.ok, false);
  assert.equal(bad.nextLit.length, 0);

  const t1 = logic.evalTorchStep([], 'hook');
  const t2 = logic.evalTorchStep(t1.nextLit, 'heart');
  const t3 = logic.evalTorchStep(t2.nextLit, 'natron');
  const t4 = logic.evalTorchStep(t3.nextLit, 'linen');
  assert.equal(t4.ok, true);
  assert.equal(t4.completed, true);
});
