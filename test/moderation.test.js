'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {review}=require('../moderation');
const clean={'sexual':false,'violence':false,'violence/graphic':false,'harassment/threatening':false,'hate/threatening':false,'self-harm':false};
const response=categories=>async()=>({ok:true,json:async()=>({results:[{categories}]})});
test('safe classifier result auto approves',async()=>assert.equal((await review('fiesta',{key:'test',fetch:response(clean)})).state,'approved'));
test('explicit/violent result waits for review',async()=>{for(const c of Object.keys(clean))assert.equal((await review('test',{key:'test',fetch:response({...clean,[c]:true})})).state,'pending')});
test('missing key, service errors and incomplete results never auto approve',async()=>{
 assert.equal((await review('test',{key:''})).state,'pending');
 assert.equal((await review('test',{key:'test',fetch:async()=>{throw Error('offline')}})).state,'pending');
 assert.equal((await review('test',{key:'test',fetch:response({})})).state,'pending');
});
