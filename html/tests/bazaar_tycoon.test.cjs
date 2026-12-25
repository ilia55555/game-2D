/* Run with Node >=18: node html/tests/bazaar_tycoon.test.cjs. No dependencies. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'../bazaar_tycoon.html'),'utf8');
const scripts=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
for(const s of scripts)new Function(s);
const E=new Function(scripts[0]+'\nreturn ECON;')();
const players=n=>Array.from({length:n},(_,i)=>({name:'P'+i,ai:true,color:'#fff'}));
const finite=g=>{const m=g.macro;for(const k of ['cpi','inf','rate','u','housing','wage'])assert(Number.isFinite(m[k]),k);for(const p of g.players){assert(Number.isFinite(p.cash)&&Number.isFinite(p.debt)&&Number.isFinite(p.deposit));if(!p.bankrupt)assert(p.cash>=0,'negative cash for '+p.name);}};
function play(seed,n=4,days=40){const g=E.newGame({players:players(n),days,seed});let guard=0;while(!g.over&&guard++<5000){E.aiTurn(g,g.players[g.cur]);finite(g);E.endTurn(g);}assert(g.over,'game ended');return g;}
function test(name,f){f();console.log('PASS',name);}

test('Full AI games end with finite economy and a ranking',()=>{
 let bankrupts=0,cycles=new Set();
 for(let s=1;s<=40;s++){const g=play(s);assert(g.ranking.length===4);bankrupts+=g.players.filter(p=>p.bankrupt).length;g.macro.history.forEach(h=>cycles.add(h.cycle));assert(g.macro.cpi>0.5&&g.macro.cpi<50);}
 assert(cycles.size>=3,'business cycle moves');
 console.log('  bankruptcies across 40 games:',bankrupts);
});
test('Transport depends on wealth and position',()=>{
 const g=E.newGame({players:players(2),seed:3}),p=g.players[0];
 const ops=Object.fromEntries(E.transportOptions(g,p).map(o=>[o.id,o.ok]));
 assert(ops.walk&&ops.bus&&ops.taxi&&!ops.heli&&!ops.metro);
 p.cash=100000;assert(E.transportOptions(g,p).find(o=>o.id==='heli').ok);
 const r=E.startMove(g,p,'heli',5);assert.equal(p.pos,5);assert.equal(r.path.length,5);
 E.endTurn(g);E.endTurn(g);
 assert(E.transportOptions(g,p).find(o=>o.id==='metro').ok,'metro available on a station');
 E.startMove(g,p,'metro',23);assert.equal(p.pos,23);
});
test('Taxi lets the player choose one die or the sum',()=>{
 const g=E.newGame({players:players(2),seed:9}),p=g.players[0];
 const r=E.startMove(g,p,'taxi');assert(r.taxi);E.finishTaxi(g,p,r.taxi[0]);assert.equal(p.pos,r.taxi[0]);
});
test('Building rules: second floor needs the whole district',()=>{
 const g=E.newGame({players:players(2),seed:4}),p=g.players[0];
 g.tiles[1].owner=0;assert.equal(E.build(g,p,1,'com'),null);assert(E.build(g,p,1,'com'));
 g.tiles[3].owner=0;assert.equal(E.build(g,p,1,'com'),null);assert.equal(g.tiles[1].level,2);
 assert(E.dailyBiz(g,1)>0);
});
test('Liquidation precedes bankruptcy and releases property',()=>{
 const g=E.newGame({players:players(3),seed:5}),p=g.players[0];
 g.tiles[6].owner=0;g.tiles[6].level=1;g.tiles[6].btype='res';p.cash=0;
 assert(E.pay(g,p,50,null,'test'));assert(!p.bankrupt);
 assert(!E.pay(g,p,1e7,null,'test'));assert(p.bankrupt);assert.equal(g.tiles[6].owner,null);
});
test('Company IPO raises cash and keeps founder majority',()=>{
 const g=E.newGame({players:players(2),seed:6}),p=g.players[0],q=g.players[1];
 g.tiles[1].owner=0;g.tiles[3].owner=0;E.build(g,p,1,'ind');E.build(g,p,3,'ind');
 assert.equal(E.foundCompany(g,p),null);const id=p.company,c0=p.cash;
 assert.equal(E.sellStock(g,p,id,40),null);assert(p.cash>c0);assert(E.sellStock(g,p,id,20),'majority guard');
 assert.equal(E.buyStock(g,q,id,10),null);assert.equal(q.stocks[id],10);
});
test('Loans cost interest and inflation raises prices',()=>{
 const g=E.newGame({players:players(2),seed:7}),p=g.players[0];
 assert.equal(E.borrow(g,p,500),null);const c=E.dailyCosts(g,p);assert(c.interest>0);
 const v=E.landValue(g,30);g.macro.shock=0.05;for(let i=0;i<5;i++)E.endOfDay(g);assert(g.macro.cpi>1.05);assert(E.landValue(g,30)!==v);
});
