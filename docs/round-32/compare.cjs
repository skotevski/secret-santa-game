// Recheck opening rolls, match lengths and opportunities for local Events.
const fs=require('node:fs'), assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'board.html'),'utf8').split('<script>')[1].split('</script>')[0];
const part=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const engine=source.split('const star=')[0]+part('function layout()', 'function restart()')+
  part('function sampleDecisions(', '// Match length estimates')+part('const layoutFigures=', 'let trialPlan=');
new Function('assert','source',engine+'\n('+compare.toString()+')()')(assert,source);

function compare(){
rules={bossSite:"p37",avoid:3,rounds:20,price:15,start:15,rise:2,gain:3,loss:3,luck:2,policy:2,takeStar:3,stake:2,scale:'gradual',edge:.02,second:true,finalRate:0,leader:'all',credit:2,profile:0,targetLeader:false,press:'both',switchPick:true};
  rules.spacing='C';rules.rounds=40;layout();
  const n=3000,stats=[3,6,9,12].map(code=>({length:code>6?code-6:code,seek:code>6,players:0,teams:0,eligibleTeams:0,eligiblePlayers:0,visits:0,eligible:0,offers:0,show:0,allTeams:0})),
   surge=[10,20].map(duration=>({duration,n:0,reach:0,sold:0,base:0}));
  const toss={none:0,one:0,two:0,multi:0,heads:0,tails:0};

  for(let seed=1;seed<=n;seed++){
    const {teams,tosses}=openingOrder(seed);
    toss[['none','one','two'][tosses.length]]++;
    if(teams.some(t=>teams.filter(u=>u.total===t.total).length>2))toss.multi++;
    for(const t of tosses){
      toss[t.winner===t.heads?'heads':'tails']++;
      assert.equal(teams.filter(u=>u.total===t.total).length,2);
      assert.equal(teams.find(u=>u.total===t.total).id,t.winner)
    }
    const choices=sampleDecisions(seed);
    for(const s of stats){
      rules.closing=s.length;rules.seekEnd=s.seek;
      const g=simulate(seed,4,choices,{},2);
      const visitors=new Set(),rich=new Set();
      let any=false;
      for(const f of g.slice(-5*s.length)){
        for(const v of f.visits.filter(v=>v.type==='casino')){
          visitors.add(f.p);s.visits++;
          if(v.eligible){s.eligible++;rich.add(f.p)}
          if(v.offer){s.offers++;any=true}
        }
      }
      s.show+=Number(any);
      const count=new Set([...visitors].map(p=>p>>1)).size;
      s.players+=visitors.size;s.teams+=count;
      s.eligibleTeams+=new Set([...rich].map(p=>p>>1)).size;
      s.allTeams+=Number(count===5);
      s.eligiblePlayers+=rich.size;
      if(s.length!==6||s.seek)continue;
      for(let t=1;t<=180;t++){
        if(g[t].landed!=='boss')continue;
        for(const study of surge){
          const change={after:t,duration:study.duration};
          const alt=simulate(seed,4,choices,{},2,true,change);
          study.n++;
          study.reach+=Number(alt.slice(t+1,t+1+study.duration).some(f=>f.starChecks.length));
          study.sold+=Number(!!change.sold);
          study.base+=Number(g.slice(t+1,t+1+study.duration).some(f=>f.claim));
          if(change.sold)assert.ok(change.sold>t&&change.sold<=t+study.duration)
        }
      }
    }
  }
  console.log(JSON.stringify({stats,surge,toss}))
}
