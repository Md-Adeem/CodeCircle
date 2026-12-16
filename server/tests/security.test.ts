import {describe,it,expect} from 'vitest';
import {epochMatches,adminSessionFresh,validCorrection,ADMIN_MAX_AGE_MS} from '../src/modules/security/security.rules.js';
describe('Sprint 7 security rules',()=>{
 it('accepts legacy sessions only at epoch zero',()=>{expect(epochMatches(undefined,undefined)).toBe(true);expect(epochMatches(0,undefined)).toBe(true);expect(epochMatches(1,undefined)).toBe(false);expect(epochMatches(2,1)).toBe(false);expect(epochMatches(2,2)).toBe(true);});
 it('fails closed at the admin age boundary and on invalid times',()=>{const now=new Date('2026-01-01T12:00:00Z');expect(adminSessionFresh(new Date(+now-ADMIN_MAX_AGE_MS+1),now)).toBe(true);expect(adminSessionFresh(new Date(+now-ADMIN_MAX_AGE_MS),now)).toBe(false);expect(adminSessionFresh(new Date(+now+1),now)).toBe(false);expect(adminSessionFresh(new Date(NaN),now)).toBe(false);});
 it('accepts signed whole corrections only within the pilot range',()=>{for(const n of [1,-1,1000,-1000])expect(validCorrection(n)).toBe(true);for(const n of [0,1001,-1001,.5,NaN,Infinity])expect(validCorrection(n)).toBe(false);});
});
