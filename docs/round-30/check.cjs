// Compare lengths at a fixed number of moves per pawn, then test two lever cooldowns.
const fs=require('node:fs'), assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'board.html'),'utf8').split('<script>')[1].split('</script>')[0];
const part=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const engine=source.split('const star=')[0]+part('function layout()', 'function restart()')+
  part('function sampleDecisions(', '// This comparison keeps')+part('const layoutFigures=', 'let trialPlan=');
new Function('assert','source',engine+'\n('+compare.toString()+')()')(assert,source);

function compare(){
rules={bossSite:"p37",avoid:3,rounds:20,price:15,start:15,rise:2,gain:3,loss:3,luck:2,policy:2,takeStar:3,stake:2,scale:'gradual',edge:.02,second:true,finalRate:0,leader:'all',credit:2,profile:0,targetLeader:false,press:'both',switchPick:true};
  rules.spacing='C';rules.splitTurns=true;layout();
  assert.deepEqual(initialSites.filter(k=>!openingSites().includes(k)),['t2','bendW']);
  for(const rounds of [10,15,20]){
    rules.rounds=rounds;
    const histogram=[],byTeam=[0,0,0,0,0],bySeat=[0,0,0,0,0];
    const n=3000;
    let total=0,extra=0,firstRound=0,offers=0,betCount=0;
    for(let seed=1;seed<=n;seed++){
      const {order,first,second}=openingOrder(seed,true);
      assert.equal(new Set(order).size,10);
      assert.deepEqual(first.map(p=>p^1),second);
      const g=simulate(seed,4,sampleDecisions(seed),{},2);
      assert.ok(openingSites().includes(g[0].now));
      let c=0,sold=false;
      for(let t=1;t<g.length;t++){
        const f=g[t];
        assert.equal(order[(t-1)%10],f.p);
        assert.equal(f.price,g[t-1].price+2*f.starChecks.filter(x=>!x.short&&!x.declined).length);
        if(f.landed==='chance')c++;
        if(f.claim&&!sold){
          byTeam[f.p>>1]++;bySeat[(t-1)%5]++;sold=true;
          if(t<=10)firstRound++;
        }
        const bets=f.visits.filter(v=>v.type==='casino').reduce((s,v)=>s+v.bets.length+Number(!!v.target)+Number(v.pressed),0);
        betCount+=bets;
        const added=8*bets+({solo:20,duel:30,boss:10,trick:5}[f.landed]||0);
        extra+=added;
        total+=f.starChecks.filter(c=>!c.short&&!c.declined).length;
        offers+=f.starChecks.filter(c=>c.step===0&&!c.short&&!c.declined).length
      }
      histogram[c]=(histogram[c]||0)+1;
    }
    if(rounds===20)assert.ok(source.includes('const histogram='+JSON.stringify(histogram)));
    assert.equal(firstRound,0);
    assert.ok(source.includes(rounds+':'+extra/n));
    console.log(JSON.stringify({rounds,opening:bySeat,byTeam,firstRound,stars:total/n,early:offers/n,extra:extra/n,bets:betCount/n,histogram:Array.from(histogram,x=>x||0)}))
  }

  for(const shortReset of [false,true]){
    rules.shortReset=shortReset;
    let pulls=0,eligible=0,changed=0;
    for(let seed=1;seed<=3000;seed++){
      const choices=sampleDecisions(seed),g=simulate(seed,4,choices,{},2);
      const moved=[[],[],[]];
      for(let t=1;t<g.length;t++){
        for(const o of g[t].offers)if(choices[o.id]){
          moved[o.bit].push(t);pulls++
        }
      }
      for(const times of moved){
        for(let i=0;i<times.length;i++)if(times[i]+5<g.length){
          eligible++;
          if(times[i+1]<times[i]+5)changed++;
        }
      }
    }
    console.log({shortReset,pulls,eligible,changed});
  }
}
