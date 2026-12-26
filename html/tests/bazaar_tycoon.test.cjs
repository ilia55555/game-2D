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
test('Sealed second-price auction sells to the highest bidder at the second bid',()=>{
 const g=E.newGame({players:[{name:'H',ai:false},{name:'A',ai:false},{name:'B',ai:false}],seed:11});
 const r=E.runAuction(g,30,{0:500,1:300,2:0});assert.equal(r.winner,0);assert.equal(r.price,301);assert.equal(g.tiles[30].owner,0);assert.equal(g.players[0].cash,1500-301);
 const r2=E.runAuction(g,30,{1:100,2:50},0,400);assert.equal(r2.winner,null,'reserve price respected');
});
test('AI accepts profitable trades and refuses bad ones; network helps',()=>{
 const g=E.newGame({players:players(2),seed:12}),h=g.players[0],a=g.players[1];h.ai=false;
 g.tiles[28].owner=1;
 assert.equal(E.proposeTrade(g,h,a,{give:[],get:[28],cash:50,cashGet:0}).accepted,false);
 assert.equal(E.proposeTrade(g,h,a,{give:[],get:[28],cash:1200,cashGet:0}).accepted,true);assert.equal(g.tiles[28].owner,0);
});
test('Opportunities depend on network, settle on maturity and cost daily budget',()=>{
 const g=E.newGame({players:players(2),seed:13}),p=g.players[0];
 const base=E.oppsFor(g,p).length;E.setSpend(g,p,'network',3);assert(E.oppsFor(g,p).length>base);
 assert(E.dailyCosts(g,p).ops>0);
 const o=E.oppsFor(g,p).find(o=>!E.oppCheck(g,p,o)&&o.type!=='land');assert(o);
 assert.equal(E.takeOpp(g,p,o.id),null);assert.equal(p.deals.length,1);
 for(let d=0;d<8;d++)E.endOfDay(g);assert.equal(p.deals.length,0);
});
test('Tender is won by the lowest bid and pays later',()=>{
 const g=E.newGame({players:players(3),seed:14});
 g.tender={id:999,name:'x',cost:300,days:2,bids:{},day:g.day,cap:600};
 E.bidTender(g,g.players[0],500);E.bidTender(g,g.players[1],400);
 E.endOfDay(g);assert.equal(g.players[1].deals.find(d=>d.type==='tender').pay,400);
});
test('Dollar tracks inflation and can be bought and sold',()=>{
 const g=E.newGame({players:players(2),seed:15}),p=g.players[0];
 assert.equal(E.buyUsd(g,p,10),null);assert.equal(p.usd,10);
 g.macro.shock=0.05;for(let i=0;i<10;i++)E.endOfDay(g);assert(E.usdPrice(g)>50);
 assert.equal(E.sellUsd(g,p,10),null);assert.equal(p.usd,0);
});
