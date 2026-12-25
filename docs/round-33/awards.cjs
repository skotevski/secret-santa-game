// Compare award counts and tie rules on identical 40-round board outcomes.
const fs=require('node:fs'), assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'board.html'),'utf8').split('<script>')[1].split('</script>')[0];
const part=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const engine=source.split('const star=')[0]+part('function layout()', 'function restart()')+
  part('function sampleDecisions(', '// Match length estimates')+part('const layoutFigures=', 'let trialPlan=');
new Function('assert','source',engine+'\n('+compare.toString()+')()')(assert,source);

function compare(){
  rules={bossSite:"p37",avoid:3,rounds:20,price:15,start:15,rise:2,gain:3,loss:3,luck:2,policy:2,takeStar:3,stake:2,scale:'gradual',edge:.02,second:true,finalRate:0,leader:'all',credit:2,profile:0,targetLeader:false,press:'both',switchPick:true};
  rules.spacing='C';layout();
  rules.rounds=40;
  const counts=Array.from({length:4},()=>({changed:0,tied:0,multiple:0,short:0})),tied=awardPool.map(()=>0),empty=tied.slice();
  let baselineTies=0,categoryTies=0,sharedExtras=0,sharedChanged=0,sole=0,replaceChanged=0;
  const mock={coins:[-8,-2,75,10,10],scores:[5,5,4,2,2]};
  assert.deepEqual(finaleResult(mock,[],0,[],0,'draw').top,[1]);
  mock.coins[0]=-2;
  assert.deepEqual(finaleResult(mock,[],0,[],0,'draw').top,[0,1]);
  for(let id=1;id<=3000;id++){
    const game=simulate(id,4,sampleDecisions(id),{},2),final=game.at(-1);
    const data=awardData(game),order=awardOrder(id);
    assert.equal(new Set(order).size,6);
    assert.equal(data[5].row.reduce((a,b)=>a+b,0),final.pulls);
    data.forEach(({leaders},ix)=>{if(leaders.length>1)tied[ix]++;if(!leaders.length)empty[ix]++});
    const base=finaleResult(final,data,id,order,0,'draw');
    if(base.top.length>1)baselineTies++;else sole++;
    const changed=r=>base.top.length===1&&!r.top.includes(base.top[0]);
    for(let limit=0;limit<=3;limit++){
      const c=counts[limit],r=finaleResult(final,data,id,order,limit,'draw');
      assert.equal(r.cards.length,limit);
      c.changed+=Number(changed(r));c.tied+=Number(r.top.length>1);
      c.multiple+=Number(Math.max(...r.bonus)>1);
      if(limit===3){
        categoryTies+=Number(r.cards.some(({ix})=>data[ix].leaders.length>1));
        const share=finaleResult(final,data,id,order,limit,'share');
        sharedExtras+=share.bonus.reduce((a,b)=>a+b,0)-limit;
        sharedChanged+=Number(changed(share));
        const rep=finaleResult(final,data,id,order,limit,'replace');
        c.short+=Number(rep.cards.length<limit);
        replaceChanged+=Number(changed(rep));
      }
    }
  }
  assert.equal(baselineTies,17);
  console.log(JSON.stringify({counts,tied,empty,sole,categoryTies,sharedExtras,sharedChanged,replaceChanged}))
}
