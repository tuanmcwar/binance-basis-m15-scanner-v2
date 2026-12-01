import test from 'node:test';
import assert from 'node:assert/strict';
import { pumpSignal } from '../src/strategies/pumpSignal.js';
const interval=900000;
const candle=(basisRate,i)=>({basisRate,openTime:i*interval,closeTime:(i+1)*interval-1});
for (const [a,b,expected] of [[.1,4.2,'positive'],[.5,2.5,'positive'],[1,2.5,null],[-.5,2,'positive'],[-.1,-4.2,'negative'],[-2,-6,'negative'],[-1,-3,null],[1,-3.5,'negative'],[-6,-1,null],[6,1,null],[-2,0,null],[4,0,null],[.1,2.1,'positive'],[-.1,-4.1,'negative']]) {
 test(`${a} -> ${b}`,()=>assert.equal(pumpSignal(candle(a,1),candle(b,2),interval,2,4).direction,expected));
}
test('missing candle',()=>assert.equal(pumpSignal(candle(0,1),candle(5,3),interval,2,4),null));
test('missing basis',()=>assert.equal(pumpSignal(candle(null,1),candle(5,2),interval,2,4),null));
test('unclosed candle',()=>assert.equal(pumpSignal(candle(0,1),{...candle(5,2),closeTime:0},interval,2,4),null));
