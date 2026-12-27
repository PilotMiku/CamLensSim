import * as T from 'three';
import { expect, it, vi } from 'vitest';
import { PortraitMotion } from './portraitMotion';

it('turns the head before the hands, restores the shot and interrupts from the visible pose', () => {
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
  try {
    const actor = new T.Group(), head = new T.Bone(), wrist = new T.Bone();
    head.name = 'Head';
    wrist.name = 'Hand_L';
    actor.add(head, wrist);
    const pose = (amount: number) => {
      actor.position.x = amount;
      actor.scale.setScalar(1+amount*.1);
      head.rotation.y = wrist.rotation.y = amount;
      actor.updateMatrixWorld(true);
    };
    const turn = new PortraitMotion(actor, () => pose(1));
    const end = wrist.matrixWorld.clone();
    let mid = 0;
    expect(turn.preview(155, () => {
      mid = wrist.rotation.y;
      expect(mid).toBeGreaterThan(0);
      expect(head.rotation.y).toBeGreaterThan(mid);
      expect(head.rotation.y).toBeLessThan(1);
      expect(actor.position.x).toBeCloseTo(.5);
    })).toBe(true);
    expect(wrist.matrixWorld).toEqual(end);
    clock.mockReturnValue(155);
    const next = new PortraitMotion(actor, () => pose(-.2), turn);
    next.preview(155, () => expect(wrist.rotation.y).toBeCloseTo(mid));
    expect(() => next.preview(200, () => { throw Error('Interrupted'); })).toThrow('Interrupted');
    expect(wrist.rotation.y).toBeCloseTo(-.2);
    expect(actor.position.x).toBeCloseTo(-.2);
    expect(actor.scale.x).toBeCloseTo(.98);
    expect(next.preview(800, () => { throw Error('Expired'); })).toBe(false);
  } finally { clock.mockRestore(); }
});
