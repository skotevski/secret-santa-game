// Recheck opening rolls, match lengths and opportunities for local Events.
const fs=require('node:fs'), assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'board.html'),'utf8').split('<script>')[1].split('</script>')[0];
const part=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const engine=source.split('const star=')[0]+part('function layout()', 'function restart()')+
  part('function sampleDecisions(', '// Match length estimates')+part('const layoutFigures=', 'let trialPlan=');
new Function('assert','source',engine+'\n('+compare.toString()+')()')(assert,source);

function compare(){
  rules={bossSite:"p37",avoid:3,rounds:20,price:15,start:15,rise:2,gain:3,loss:3,luck:2,policy:2,takeStar:3,stake:2,scale:'gradual',edge:.02,second:true,finalRate:0,leader:'all',credit:2,profile:0,targetLeader:false,press:'both',switchPick:true};
  rules.spacing='C';layout();
  for(let n=3;n<=10;n++)for(const requested of [true,false]){
    const trio=requested&&(n===7||n===9);
    for(let seed=1;seed<=100;seed++){
      const h=hostPlan(n,requested,seed);
      assert.equal(h.trio,trio);
      assert.equal(h.m,trio?Math.floor(n/2):Math.ceil(n/2));
      assert.equal(h.layout.reduce((a,b)=>a+b),n);
      assert.deepEqual(h.controllers.flat().sort((a,b)=>a-b),Array.from({length:n},(_,i)=>i+1));
      for(const rounds of [32,36,40,44,48]){
        const frequency=Array(n).fill(0),pawns=Array(h.pawns).fill(0);
        for(const {id,total,pair} of h.roll.teams){
          assert.equal(total,pair[0].face+pair[1].face);
          for(let r=1;r<=rounds;r++){
            const {pawn,player}=h.move(id,r);
            assert.equal(pawn>>1,id);
            assert.equal(pawn,pair[(r-1)%2].p);
            assert.equal(player,h.move(id,r+6).player);
            if(trio&&id===h.special){
              assert.notEqual(player,h.move(id,r+2).player);
              assert.equal(player,h.move(id,r+3).player);
            }
            pawns[pawn]++;frequency[player-1]++
          }
        }
        assert.ok(pawns.every(turns=>turns===rounds/2));
        for(const people of h.controllers){
          const turns=people.map(p=>frequency[p-1]);
          assert.equal(turns.reduce((a,b)=>a+b),rounds);
          assert.ok(Math.max(...turns)-Math.min(...turns)<=1)
        }
      }
    }
  }
  const n=3000;
  let tied=0,partnerTies=0;
  const timers={};
  for(let seed=1;seed<=n;seed++)for(let count=4;count<=10;count++){
    const {teams,first,second,tosses}=openingOrder(seed,count);
    assert.equal(teams.length,Math.ceil(count/2));
    const sums=teams.map(t=>t.total);
    const pairs=[...new Set(sums)].filter(x=>sums.filter(v=>v===x).length===2);
    assert.deepEqual(tosses.map(t=>t.total),pairs);
    for(const t of tosses){
      const ids=teams.filter(x=>x.total===t.total).map(x=>x.id);
      assert.equal(t.winner,ids[0]);
      assert.deepEqual([t.heads,t.tails],ids.sort((a,b)=>a-b));
    }
    if(count===10&&new Set(sums).size<teams.length)tied++;
    for(const [j,{pair:[a,b],total,id}] of teams.entries()){
      assert.equal(a.face+b.face,total);
      assert.ok(j===0||sums[j-1]>=total);
      assert.ok(a.face>=b.face&&a.face<=10&&b.face>=1);
      assert.equal(first[j]>>1,id);assert.equal(second[j]>>1,id);
      if(count===10&&a.face===b.face)partnerTies++;
      assert.equal(a.p===b.p,!!(count%2&&id===teams.length-1))
    }
  }
  console.log(JSON.stringify({tied,partnerTies}));
  for(const rounds of [32,36,40,44,48]){
    rules.rounds=rounds;rules.rise=rounds>40?1:2;
    let extra=0,stars=0,offers=0,starTies=0,exact=0,oneAway=0;const overhead=[];
    const histogram=[];
    assert.deepEqual(Array.from({length:7},(_,i)=>offerRate(rounds-6+i)),[.1,.12,.12,.15,.15,.18,.18]);
    for(let seed=1;seed<=n;seed++){
      const g=simulate(seed,4,sampleDecisions(seed),{},2),order=openingOrder(seed).order;
      assert.equal(g.length,1+rounds*5);
      assert.ok(openingSites().includes(g[0].now));
      let used=0,c=0;const start=extra;
      for(let i=1;i<g.length;i++){
        const f=g[i];
        if((i-1)%5===0)used=0;
        assert.equal(f.p,order[(i-1)%10]);
        assert.equal(f.used&used,used);used=f.used;
        if(f.encounter?.state)assert.equal(f.encounter.state.round,Math.ceil(i/5));
        if(f.landed==='chance')c++;
        const sold=f.starChecks.filter(x=>!x.short&&!x.declined).length;
        stars+=sold;
        assert.equal(f.price,g[i-1].price+sold*rules.rise);
        if(f.starChecks.some(x=>!x.step&&!x.short))offers++;
        const bets=f.visits.filter(v=>v.type==='casino').reduce((s,v)=>s+v.bets.length+Number(!!v.target)+Number(v.pressed),0)+Number(!!f.duel?.rescue);
        extra+=8*bets+({solo:20,duel:30,boss:10,trick:5}[f.landed]||0);
        if(rounds===40&&i<=170&&f.landed==='event'){
          const zone=localZone(f.pos[f.p]);
          if(zone==='hub')continue;
          for(let j=0;j<3;j++){
            const key=localEffects[zone][j][0];
            const result=timers[key]??=[0,0,0];result[0]++;
            for(const mult of [1,2]){
              const preview=localPreview(g,i,j,durationFor(zone,j,mult),'E',mult);
              result[mult]+=Number(preview.hits>0)
            }
          }
        }
      }
      const {scores,coins}=g.at(-1);
      const ranked=scores.map((score,i)=>({score,cash:coins[i]})).sort((a,b)=>b.score-a.score||b.cash-a.cash);
      if(ranked[0].score===ranked[1].score){
        starTies++;
        if(ranked[0].cash===ranked[1].cash)exact++;
      }
      if(ranked[0].score===ranked[1].score+1)oneAway++;
      overhead.push(extra-start);
      histogram[c]=(histogram[c]||0)+1;
    }
    overhead.sort((a,b)=>a-b);
    const endMinutes=(seconds,perTurn,perGame)=>(seconds+rounds*(5*perTurn+perGame))/60+5;
    const overTwo=overhead.filter(s=>endMinutes(s,20,60)>120).length;
    const slow90=endMinutes(overhead[2699],20,60);
    assert.ok(source.includes(rounds+':'+extra/n));
    if(rounds===40)assert.ok(source.includes('const histogram='+JSON.stringify(histogram)));
    console.log(JSON.stringify({rounds,starTies,exact,oneAway,overTwo,slow90,extra:extra/n,stars:stars/n,offers:offers/n,histogram:Array.from(histogram,x=>x||0)}))
  }
  console.log(JSON.stringify(timers))
}
