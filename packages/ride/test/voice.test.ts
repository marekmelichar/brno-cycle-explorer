import { expect, it } from 'vitest';
import { cueText } from '../src';

const turns = [{ i: 1, kind: 'left' as const, d: 500 }, { i: 2, kind: 'right' as const, d: 530 }, { i: 3, kind: 'left' as const, d: 1000 }];

it('the voice joins the distance, the turn, the street and the turn right after it', () => {
  const t = (key: string, v?: Record<string, string | number | undefined>) => `${key.split('.').pop()}${v?.m ? ` ${v.m}` : ''}${v?.what ? ` ${v.what}` : ''}`;
  const ways = [{ name: 'Drobného', kind: null }, { name: null, kind: 'path' as const }];
  expect(cueText({ i: 0, stage: 1, distance: 103 }, turns, ways, t)).toBe('ahead 100 left, Drobného');
  expect(cueText({ i: 0, stage: 2, distance: 10 }, turns, ways, t)).toBe('now 10 left, Drobného, then right');
  expect(cueText({ i: 1, stage: 1, distance: 103 }, turns, ways, t)).toBe('ahead 100 right, path');
});
