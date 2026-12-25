// Compare solo teams with their opponents under three routing policies.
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
  const n=Number(process.argv[2]||3000);
  const variant=process.argv[3]||'one';
  const twoPawns=variant==='two',shortDie=variant==='short';
  for(const players of (process.argv[4]?[Number(process.argv[4])]:[9,7,5,3]))for(const mode of (shortDie?['casino']:['race','split','casino'])){
    const teams=Math.ceil(players/2),solo=teams-1;
    const stats=()=>({stars:0,sales:0,early:0,checks:0,short:0,visits:0,items:0,wins:0,post:0,bonus:0,duels:0,steps:0});
    const self=stats(),pairs=stats();
    const sizes=[...Array(teams-1).fill(2),twoPawns?2:1],count=players+Number(twoPawns);
    for(let id=1;id<=n;id++){
      const trial={players:count,twoPawns,shortDie,boost:6,prize:4,raceOnly:mode==='race'};
      const g=simulate(id,4,sampleDecisions(id),{},mode==='casino'?2:0,true,null,trial);
      const last=g.at(-1),data=awardData(g);
      assert.equal(last.scores.length,teams);assert.equal(last.pos.length,count);
      assert.equal(g.length,1+40*teams);
      const pre=finaleResult(last,data,id,0),post=finaleResult(last,data,id,3);
      const turns=Array(count).fill(0);
      for(let k=0;k<teams;k++){
        const x=k===solo?self:pairs;
        x.stars+=last.scores[k];x.bonus+=post.bonus[k];
        if(pre.top.includes(k))x.wins+=1/pre.top.length;
        if(post.top.includes(k))x.post+=1/post.top.length
      }
      for(let t=1;t<g.length;t++){
        const f=g[t],k=f.p>>1,x=k===solo?self:pairs;
        turns[f.p]++;
        assert.ok(f.p<count);if(shortDie&&k===solo)assert.ok(f.die<=5);
        if(f.recipient>=0)assert.ok(f.recipient<count);
        if(f.mini)assert.ok(f.mini.team<teams);
        if(f.duel){
          x.duels++;
          (f.duel.rival===solo?self:pairs).duels++;
          assert.ok(f.duel.rival<teams&&f.duel.rival!==k);
          if(k===solo||f.duel.rival===solo)assert.ok(!f.encounter.options.find(o=>o.rival===f.duel.rival).paired)
        }
        x.steps+=f.path.length-1;
        x.items+=Number(!!f.pickup);
        x.visits+=f.visits.filter(v=>v.type==='casino').length;
        for(const c of f.starChecks){
          x.checks++;
          if(c.short)x.short++;
          else if(!c.declined){x.sales++;if(!c.step)x.early++}
        }
      }
      for(let p=0;p<count;p++)assert.equal(turns[p],40/sizes[p>>1]);
    }
    const avg=(s,m)=>Object.fromEntries(Object.entries(s).map(([key,v])=>[key,+(v/m).toFixed(5)]));
    console.log(JSON.stringify({players,mode,n,solo:avg(self,n),pair:avg(pairs,n*(teams-1))}))
  }
}
