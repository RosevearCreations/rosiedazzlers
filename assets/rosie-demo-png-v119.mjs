// Strict non-interlaced, 8-bit PNG scanline integrity verification. Reject unsupported encodings rather than silently accept.
const MAX=20*1024*1024;
function need(ok,message){if(!ok)throw Error(message);}
const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);return c>>>0;});
function crc(bytes,start,end){let c=0xffffffff;for(let i=start;i<end;i++)c=table[(c^bytes[i])&255]^(c>>>8);return (c^0xffffffff)>>>0;}
export async function validatePngData(bytes,width,height){
 const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes),v=new DataView(b.buffer,b.byteOffset,b.byteLength);
 need(b.length>=57&&b.length<=MAX&&[137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x),'Invalid PNG signature or size');
 let at=8,head=false,end=false,started=false,closed=false,channels=0,parts=[],length=0;
 while(at+12<=b.length){
  const n=v.getUint32(at),next=at+12+n;need(next<=b.length,'Truncated PNG chunk');
  const name=String.fromCharCode(...b.subarray(at+4,at+8));need(/^[A-Za-z]{4}$/.test(name)&&crc(b,at+4,at+8+n)===v.getUint32(at+8+n),'Invalid PNG chunk CRC');
  if(!head){need(name==='IHDR'&&n===13,'Missing PNG IHDR');need(v.getUint32(at+8)===width&&v.getUint32(at+12)===height,'PNG dimensions changed');
   channels=({0:1,2:3,4:2,6:4})[b[at+17]]||0;
   need(b[at+16]===8&&channels&&b[at+18]===0&&b[at+19]===0&&b[at+20]===0,'Unsupported PNG encoding; export RGB/RGBA 8-bit non-interlaced PNG');
   head=true;
  }else if(name==='IDAT'){need(!closed,'Discontinuous PNG IDAT');started=true;length+=n;parts.push(b.subarray(at+8,at+8+n));}
  else if(name==='IEND'){need(n===0&&started&&next===b.length,'Invalid PNG end');end=true;break;}
  else{if(started)closed=true;need(name!=='IHDR'&&(/^[a-z]/.test(name)||name==='PLTE'),'Unsupported critical PNG chunk');}
  at=next;
 }
 need(head&&end&&started&&length>0,'Missing PNG image data');
 const stride=width*channels+1,expected=stride*height;need(expected<=65*1024*1024,'PNG decompression limit');
 const compressed=new Uint8Array(length);let p=0;for(const part of parts){compressed.set(part,p);p+=part.length;}
 const reader=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
 let count=0;
 try{for(;;){const r=await reader.read();if(r.done)break;need(count+r.value.length<=expected,'PNG decompression exceeds expected size');for(let i=0;i<r.value.length;i++)if((count+i)%stride===0)need(r.value[i]<=4,'Invalid PNG scanline filter');count+=r.value.length;}need(count===expected,'Truncated PNG scanlines');}finally{await reader.cancel().catch(()=>{});}
 return true;
}
