// Compare award counts and tie rules on identical 40-round board outcomes.
const fs=require('node:fs'), assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'board.html'),'utf8').split('<script>')[1].split('</script>')[0];
const part=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const engine=source.split('const star=')[0]+part('function layout()', 'function restart()')+
  part('function sampleDecisions(', '// Match length estimates')+part('const layoutFigures=', 'let trialPlan=');
new Function('assert','source','prize',engine+'\n('+compare.toString()+')()')(assert,source,Number(process.argv[2]??8));

function compare(){
  rules={bossSite:"p37",avoid:3,rounds:20,price:15,start:15,rise:2,gain:3,loss:3,luck:2,policy:2,takeStar:3,stake:2,scale:'gradual',edge:.02,second:true,finalRate:0,leader:'all',credit:2,profile:0,targetLeader:false,press:'both',switchPick:true};
  rules.spacing='C';layout();
  rules.rounds=40;
  const fake={scores:[3,3,3,1,0],coins:[-3,-3,-5,100,100]};
  assert.deepEqual(finaleResult(fake,[],1,0).top,[0,1]);
  const fixture=awardData([{}, {p:0,visits:[{type:'casino',bets:[{stake:5,delta:10},{stake:5,delta:-5}]}],delta:6,paid:15,duel:{change:-3,loser:0,rival:1},scores:fake.scores,mini:{team:0,coins:12}}]);
  assert.deepEqual(fixture.map(d=>d.row[0]),[10,5,28,28,1,0]);
  assert.equal(fixture[2].row[1],3);
  for(const w of [0,5,6]){
    assert.equal(coinMultiplier(200-w*5,w),1);
    if(w)assert.equal(coinMultiplier(201-w*5,w),2)
  }
  const awardStats=[3,4,5].map(count=>({count,changed:0,tied:0,short:0,draw:0,multi:0,three:0}));
  const windows=[0,5,6].map(boost=>({boost,stars:0,finalCash:0,affected:0,changed:0}));
  const core=[3,4].map(count=>({count,short:0,draw:0,changed:0}));
  let sole=0,starting=0;
  function stats(r,d,b,id,c){
    const out=finaleResult(r,d,id,c.count,!!('multi' in c));
    if(out.cards.length<c.count)c.short++;
    if(out.cards.some(x=>d[x.ix].leaders.length>1))c.draw++;
    if(b.top.length===1&&!out.top.includes(b.top[0]))c.changed++;
    if('multi' in c){
      if(Math.max(...out.bonus)>1)c.multi++;
      if(Math.max(...out.bonus)>2)c.three++;
      if(out.top.length>1)c.tied++
    }
  }
  for(let id=1;id<=3000;id++){
    const picks=sampleDecisions(id);
    let base,standings;
    for(const w of windows){
      const game=simulate(id,4,picks,{},2,false,null,{boost:w.boost,prize});
      const final=game.at(-1),blank=finaleResult(final,[],id,0);
      if(!base){base=game;standings=blank;if(blank.top.length===1)starting++}
      else if(standings.top.length===1&&!blank.top.includes(standings.top[0]))w.changed++;
      assert.equal(game.filter(f=>f.mini).length,40);
      assert.equal(final.mini.coins,Math.round(prize*1.5));
      const people=new Set();
      for(let t=171;t<=200;t++){
        const f=game[t],boosted=t>200-5*w.boost;
        if(f.landed==='blue')assert.equal(f.delta,boosted?6:3);
        if(f.landed==='red')assert.ok(f.delta>=(boosted?-6:-3)&&f.delta<=0);
        if(boosted&&['blue','red'].includes(f.landed))people.add(f.p);
        w.stars+=f.starChecks.filter(x=>!x.short&&!x.declined).length;
      }
      w.affected+=people.size;
      w.finalCash+=final.coins.reduce((a,b)=>a+b,0);
      if(w.boost===6){
        const d=awardData(game);
        assert.equal(d[4].row.reduce((a,b)=>a+b,0),40);
        if(blank.top.length===1)sole++;
        for(const c of [...core,...awardStats])stats(final,d,blank,id,c)
      }
    }
  }
  console.log(JSON.stringify({prize,windows,sole,starting,core,awardStats}))
}
