// The price of a fall (docs/HERO.md §Death): which rank of the tree a fall takes.
import { describe, expect, it } from 'vitest';
import { rankToLose, isBlowNode, skillNode } from '../../../src/sim/hero/skills';
import { FALL_PURSE } from '../../../src/sim/hero';

describe('the price of a fall', () => {
  it('takes a fifth of the purse', () => {
    expect(FALL_PURSE).toBe(0.2);
  });

  it('takes nothing from an empty tree', () => {
    expect(rankToLose('knight', {})).toBeNull();
  });

  it('takes the blows first: Swordwork before Vigour in the trunk', () => {
    expect(rankToLose('knight', { 'knight.trunk.vigour': 3, 'knight.trunk.swordwork': 2 })).toBe('knight.trunk.swordwork');
    expect(isBlowNode(skillNode('knight.trunk.swordwork')!)).toBe(true);
    expect(isBlowNode(skillNode('knight.trunk.vigour')!)).toBe(false);
  });

  it('only from the top of a path, so nothing above loses its footing', () => {
    // templar: faith (tier 1) holds up lay_hands (tier 2); the fall takes from tier 2, never faith
    const id = rankToLose('knight', { 'knight.trunk.vigour': 1, 'knight.trunk.harness': 1, 'knight.templar.faith': 3, 'knight.templar.lay_hands': 1 });
    expect(id).toBe('knight.templar.lay_hands');
  });

  it('keeps two points in the trunk while a path has any', () => {
    // swordwork is a blow, but taking it would leave one point in the trunk under the templar path
    expect(rankToLose('knight', { 'knight.trunk.swordwork': 2, 'knight.templar.faith': 1 })).toBe('knight.templar.faith');
    // with three in the trunk the blow can go
    expect(rankToLose('knight', { 'knight.trunk.swordwork': 2, 'knight.trunk.vigour': 1, 'knight.templar.faith': 1 })).toBe('knight.trunk.swordwork');
  });

  it('a skill that grants an ability keeps its last rank', () => {
    expect(rankToLose('knight', { 'knight.trunk.bash': 1 })).toBeNull();
    expect(rankToLose('knight', { 'knight.trunk.bash': 1, 'knight.trunk.vigour': 1 })).toBe('knight.trunk.vigour');
  });

  it('a damage rank high in a path goes before a lower one', () => {
    // warlord: shield_wall (1), charge (2, attack): charge is the top and a blow
    expect(rankToLose('knight', { 'knight.trunk.vigour': 1, 'knight.trunk.harness': 1, 'knight.warlord.shield_wall': 2, 'knight.warlord.charge': 2 })).toBe('knight.warlord.charge');
  });

  it('ignores another class\'s ranks', () => {
    expect(rankToLose('archer', { 'knight.trunk.swordwork': 3 })).toBeNull();
  });
});
