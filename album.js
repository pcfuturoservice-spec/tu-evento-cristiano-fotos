'use strict';
const fs=require('node:fs');
const {Readable}=require('node:stream');
const {pipeline}=require('node:stream/promises');
const table=Array.from({length:256},(_,v)=>{for(let i=0;i<8;i++)v=(v>>>1)^((v&1)?0xedb88320:0);return v>>>0});
async function* zip(entries){
 const central=[];let offset=0;
 for(const entry of entries){
  const name=Buffer.from(entry.name);let crc=0xffffffff,size=0;
  const chunks=()=>entry.file?fs.createReadStream(entry.file):[entry.data];
  for await(const data of chunks()){size+=data.length;for(const byte of data)crc=(crc>>>8)^table[(crc^byte)&255]}
  crc=(crc^0xffffffff)>>>0;
  if(offset+size>0xffffffff)throw Error('El álbum supera el tamaño ZIP permitido');
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(0x800,6);h.writeUInt16LE(33,12);h.writeUInt32LE(crc,14);h.writeUInt32LE(size,18);h.writeUInt32LE(size,22);h.writeUInt16LE(name.length,26);
  yield h;yield name;for await(const data of chunks())yield data;
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt16LE(33,14);c.writeUInt32LE(crc,16);c.writeUInt32LE(size,20);c.writeUInt32LE(size,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(offset,42);central.push(c,name);offset+=h.length+name.length+size;
 }
 const size=central.reduce((n,b)=>n+b.length,0),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(size,12);end.writeUInt32LE(offset,16);
 yield* central;yield end;
}
module.exports={sendAlbum:(res,entries)=>pipeline(Readable.from(zip(entries)),res)};
