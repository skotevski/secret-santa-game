// Reproduce the layout C chance distribution and verify the exchanges from this snapshot without a browser.
const fs=require('node:fs'), assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'board.html'),'utf8').split('<script>')[1].split('</script>')[0];
const part=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const engine=source.split('const star=')[0]+part('function layout()', 'function restart()')+
  part('function sampleDecisions(', 'function estimateTime()')+part('const layoutFigures=', 'let trialPlan=');
new Function('assert','source',engine+'\n('+compare.toString()+')()')(assert,source);

function compare(){
rules={bossSite:"p37",avoid:3,rounds:20,price:15,start:15,rise:2,gain:3,loss:3,luck:2,policy:2,takeStar:3,stake:2,scale:'gradual',edge:.02,second:true,finalRate:0,leader:'all',credit:2,profile:0,targetLeader:false,press:'both',switchPick:true};
  const tests={temporary:0, exchanges:0, redraws:0};
  const sum=a=>a.reduce((x,y)=>x+y,0);
  const n=3000;
  const histogram=[];
  for(const spacing of ['C']){
    rules.spacing=spacing;
    layout();
    const gaps=[];
    for(let q=0;q<4;q++)for(const mask of [q%2,q%2+2]){
      const nodes=Object.keys(kinds[q]).filter(x=>kinds[q][x]==='event');
      assert.equal(nodes.length,3);
      gaps.push(Math.min(...nodes.flatMap(x=>nodes.filter(y=>x!==y).map(y=>boards[mask].dist[x][y]))));
    }
    const counts={east:0,hub:0,west:0};
    let consecutive=0,eligible=0,repeat=0,allThree=0;
    for(let seed=1;seed<=n;seed++){
      const game=simulate(seed,6,sampleDecisions(seed),{},2);
      const visits=game.filter(f=>f.landed==='chance').length;
      histogram[visits]=(histogram[visits]||0)+1;
      const sites=new Set();
      let paired=false;
      for(let t=1;t<game.length;t++){
        const f=game[t];
        if(spacing==='C'&&f.landed==='chance'){
          for(let i=0;i<=6;i++){
            const a=seed%5,b=(a+1+t%4)%5;
            const h=chanceSettle(f,{a,b,effect:i});
            tests.exchanges++;
            if(h.fallback){tests.redraws++;assert.notEqual(h.effect,6)}
            for(const k of ['coins','scores','counts'])assert.equal(sum(h[k]),sum(f[k]));
            assert.ok(h.counts.every(x=>x>=0&&x<=3)&&h.scores.every(x=>x>=0));
            assert.ok(h.coins.every((x,j)=>x>=Math.min(0,f.coins[j])));
          }
        }
        if(f.landed!=='event')continue;
        const z=localZone(f.pos[f.p]),next=game[t+10];
        sites.add(z);
        counts[z]++;
        if(next){
          assert.equal(next.p,f.p);
          eligible++;
          if(next.landed==='event'&&localZone(next.pos[f.p])!==z){paired=true;repeat++}
        }
        if(spacing!=='C'||z==='hub')continue;
        tests.temporary++;
        for(const long of [0,2,3]){
          const {history,stack}=regionHistory(game,t,z,long);
          assert.ok(stack.length<=2);
          const variant=long||'mixed',action=history.at(-1).msg.split(' ')[0]+' '+variant;
          tests[action]=(tests[action]||0)+1;
          if(t+30>=game.length)continue;
          for(let i=0;i<3;i++){
            const name=localEffects[z][i][0]+' '+variant;
            const trial=localPreview(game,t,i,durationFor(z,i,long),'E',long);
            const row=tests[name]??={hits:0,visits:0};
            row.visits++;
            if(trial.hits)row.hits++;
          }
        }
      }
      if(paired)consecutive++;
      if(sites.size===3)allThree++;
    }
    const visits=sum(Object.values(counts));
    console.log({spacing,gaps,counts,visits,consecutive,repeat,eligible,allThree});
    assert.deepEqual([Math.min(...gaps),visits,consecutive],layoutFigures[spacing].slice(0,3));
  }
  console.log(tests);
  const probability=p=>histogram.reduce((acc,num,k)=>acc+num*(1-(1-p)**k),0)/n;
  console.log({histogram});
  assert.ok(source.includes('const histogram='+JSON.stringify(histogram)), 'Update odds panel for new visit distribution');
  assert.equal(histogram.reduce((s,num,k)=>s+num*k,0),tests.exchanges/7);
  for(const p of [.001,.0025,.005,.01]){
    const chance=probability(p);
    console.log({p, chance, gamesPerOffer:1/chance, gamesPerHitAtOneThird:1/probability(p/3)});
  }
}
