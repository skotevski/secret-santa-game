// Stress-test availability of end awards and team turn rotation.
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
  for(const players of [3,4,5,6,7,8,9,10])for(const trio of [false,true]){
    const h=hostPlan(players,trio,37);
    for(let r=1;r<=40;r++)for(let i=0;i<h.m;i++){
      const roles=h.roles(i,r);
      assert.deepEqual(roles.nominees,h.controllers[i]);
      assert.equal(roles.duel.length,Math.min(2,h.layout[i]));
      assert.deepEqual(roles.duel,[...new Set([roles.current.player,roles.next.player])]);
      if(h.trio&&i===h.special){
        assert.equal(h.marked.length,2);
        assert.equal(h.marked[0].face+h.marked[1].face,h.roll.teams.find(t=>t.id===i).total);
        assert.deepEqual(new Set(h.marked.concat(h.extra).map(x=>x.player)),new Set(roles.nominees));
        assert.ok(h.marked.concat(h.extra).find(x=>x.player===h.controllers[i][0]).face===Math.max(...h.marked.concat(h.extra).map(x=>x.face)))
      }
      const a=h.move(i,r),b=h.move(i,r+1),c=h.move(i,r+2);
      assert.notEqual(a.pawn,b.pawn);assert.equal(a.pawn,c.pawn);
      assert.equal(a.player===c.player,h.layout[i]!==3);
      assert.equal(a.player===b.player,h.layout[i]===1)
    }
  }
  for(const count of [4,6,8,10])for(const rounds of [10,40]){
    rules.rounds=rounds;
    const n=1000,missing=[0,0,0,0,0,0],empty=awardPool.map(()=>0);
    for(let id=1;id<=n;id++){
      const g=simulate(id,4,sampleDecisions(id),{},2,true,null,{players:count,boost:6,prize:4});
      const data=awardData(g),order=awardOrder(id,data,true);
      assert.equal(order.length,new Set(order).size);
      assert.equal(order.length,data.filter(d=>d.best>0).length);
      data.forEach((d,i)=>{if(!d.leaders.length)empty[i]++});
      for(let k=3;k<=5;k++){
        const result=finaleResult(g.at(-1),data,id,k);
        assert.equal(result.cards.length,Math.min(k,order.length));
        if(result.cards.length<k)missing[k]++
      }
    }
    console.log(JSON.stringify({teams:count/2,rounds,n,short3:missing[3],short4:missing[4],short5:missing[5],empty}))
  }
}
