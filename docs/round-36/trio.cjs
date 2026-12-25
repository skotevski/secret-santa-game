// Compare teams of three with pairs. The last team contains the trio.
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
  for(const players of [9,7,5])for(const mode of ['casino','race','split','individual']){
    const teams=Math.floor(players/2),last=teams-1;
    const outcomes=[];
    for(const trio of [2,3]){
      const hits={pre:0,post:0,stars:0,pairStars:0,checks:0,purchases:0,visits:0,awards:0,minis:0,steps:0};
      for(let seed=1;seed<=n;seed++){
        const cfg={players,trio,boost:6,prize:4,byPlayer:mode==='individual',raceOnly:mode==='race'};
        const game=simulate(seed,4,sampleDecisions(seed),{},['race','split'].includes(mode)?0:2,true,null,cfg);
        const final=game.at(-1),data=awardData(game);
        assert.equal(final.scores.length,teams); assert.equal(final.pos.length,players-3+trio);
        assert.equal(game.length,1+40*teams);
        const pre=finaleResult(final,data,seed,0),post=finaleResult(final,data,seed,3);
        const turns=Array(final.pos.length).fill(0);
        const order=openingOrder(seed,teams*2).teams.map(t=>t.id);
        if(pre.top.includes(last))hits.pre+=1/pre.top.length;
        if(post.top.includes(last))hits.post+=1/post.top.length;
        hits.stars+=final.scores[last];hits.pairStars+=final.scores.slice(0,last).reduce((a,b)=>a+b)/(teams-1);
        hits.awards+=post.bonus[last];hits.minis+=data[4].row[last];
        assert.equal(data[4].row.reduce((a,b)=>a+b),40);
        for(let t=1;t<game.length;t++){
          const f=game[t],k=f.owner;
          turns[f.p]++;
          assert.equal(k,order[(t-1)%teams]);
          assert.equal(k,Math.min(f.p>>1,last));
          if(f.duel)assert.ok(f.duel.rival<teams&&f.duel.rival!==k);
          if(f.recipient>=0)assert.equal(Math.min(f.recipient>>1,last),k);
          if(f.mini)assert.equal(f.mini.coins,t===game.length-1?6:4);
          if(k!==last)continue;
          hits.steps+=f.path.length-1;
          hits.checks+=f.starChecks.length;
          hits.purchases+=f.starChecks.filter(c=>!c.short&&!c.declined).length;
          hits.visits+=f.visits.filter(v=>v.type==='casino').length
        }
        assert.deepEqual(turns.slice(-trio).sort(),trio===3?[13,13,14]:[20,20]);
        assert.ok(turns.slice(0,-trio).every(x=>x===20));
      }
      outcomes.push({pawns:trio,...Object.fromEntries(Object.entries(hits).map(([k,v])=>[k,+(v/n).toFixed(6)]))})
    }
    console.log(JSON.stringify({players,mode,n,outcomes}))
  }
}
