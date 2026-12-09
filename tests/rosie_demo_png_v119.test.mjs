import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {validatePngData} from '../assets/rosie-demo-png-v119.mjs';
const crc=(b)=>{let c=0xffffffff;for(const x of b){c^=x;for(let j=0;j<8;j++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;}return (c^0xffffffff)>>>0;};
function chunk(name,data){const k=Buffer.from(name),b=Buffer.concat([k,data]),l=Buffer.alloc(4),c=Buffer.alloc(4);l.writeUInt32BE(data.length);c.writeUInt32BE(crc(b));return Buffer.concat([l,b,c]);}
function png(scan){const h=Buffer.alloc(13);h.writeUInt32BE(2,0);h.writeUInt32BE(1,4);h[8]=8;h[9]=2;return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',h),chunk('IDAT',deflateSync(scan)),chunk('IEND',Buffer.alloc(0))]);}
test('PNG complete scanlines, CRC and dimensions',async()=>{const b=png(Buffer.from([0,255,0,0,0,0,255]));assert.equal(await validatePngData(b,2,1),true);await assert.rejects(()=>validatePngData(b,1,1));await assert.rejects(()=>validatePngData(b.subarray(0,b.length-1),2,1));const corrupt=Buffer.from(b);corrupt[44]^=1;await assert.rejects(()=>validatePngData(corrupt,2,1));await assert.rejects(()=>validatePngData(png(Buffer.from([5,1,2,3,4,5,6])),2,1));await assert.rejects(()=>validatePngData(png(Buffer.alloc(8)),2,1));});
