// Reproduce the layout C chance distribution and verify the exchanges from this snapshot without a browser.
const fs=require('node:fs'), assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'board.html'),'utf8').split('<script>')[1].split('</script>')[0];
const part=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const engine=source.split('const star=')[0]+part('function layout()', 'function restart()')+
  part('function sampleDecisions(', 'function estimateTime()')+part('const layoutFigures=', 'let trialPlan=');
new Function('assert','source',engine+'\n('+compare.toString()+')()')(assert,source);

function compare(){
rules={bossSite:"p37",avoid:3,rounds:20,price:15,start:15,rise:2,gain:3,loss:3,luck:2,policy:2,takeStar:3,stake:2,scale:'gradual',edge:.02,second:true,finalRate:0,leader:'all',credit:2,profile:0,targetLeader:false,press:'both',switchPick:true};
  const n=3000;
  rules.spacing='C';layout();
  for(const early of [false,true]){
    rules.early=early;
    const histogram=[],first=[0,0,0,0,0];
    let offers=0,buys=0,matches=0,total=0,twice=0,visits=0,checks=0,multiple=0,skipped=0;
    for(let seed=1;seed<=n;seed++){
      const choices=sampleDecisions(seed);
      const g=simulate(seed,4,choices,{},2);
      let count=0,any=false,opening=true,pending=new Set();
      for(let t=1;t<g.length;t++){
        const f=g[t],before=g[t-1],k=f.p>>1;
        const offer=f.starChecks.find(c=>c.step===0);
        assert.equal(!!offer,pending.delete(f.p)&&before.pos[f.p]===before.now);
        if(offer){
          offers++;
          assert.equal(offer.site,before.now);
          assert.equal(offer.price,before.price);
          assert.equal(offer.short,Math.max(0,before.price-before.coins[k]));
          if(!offer.short){
            buys++;any=true;
            if(skipped<50){
              const pass=simulate(seed,4,{...choices,[20*t]:true},{},2)[t];
              assert.ok(pass.starChecks[0].declined);
              assert.equal(pass.die,f.die);
              assert.equal(pass.paid,pass.starChecks.filter(c=>c.step&&!c.short).reduce((s,c)=>s+c.price,0));
              skipped++;
            }
          }
        }
        const sold=f.starChecks.filter(c=>!c.short&&!c.declined);
        assert.equal(f.paid,sold.reduce((s,c)=>s+c.price,0));
        assert.equal(before.price+sold.length*rules.rise,f.price);
        if(sold.length){
          if(opening){first[k]++;opening=false}
          total+=sold.length;
          if(offer&&!offer.short&&sold.length>1)twice++;
          if(early){
            pending.clear();
            const c=sold.at(-1),s=c.step?f.steps[c.step-1]:before;
            const target=c.step?s.now:before.preview;
            s.pos.forEach((v,i)=>{if(v===target)pending.add(i)});
            if(pending.size>1)multiple++
          }
        }
        if(f.landed==='chance'&&early){
          count++;visits++;
          for(let i=0;i<7;i++){
            const a=seed%5,b=(a+1+t%4)%5,h=chanceSettle(f,{a,b,effect:i});
            const sum=arr=>arr.reduce((a,b)=>a+b,0);
            for(const key of ['coins','scores','counts'])assert.equal(sum(f[key]),sum(h[key]));
            assert.ok(h.counts.every(x=>x>=0&&x<=3));
            assert.ok(h.scores.every(x=>x>=0));
            assert.ok(h.coins.every((x,j)=>x>=Math.min(0,f.coins[j])));
            if(h.fallback)assert.notEqual(h.effect,6);
            checks++;
          }
        }
      }
      if(any)matches++;
      histogram[count]=(histogram[count]||0)+1
    }
    console.log({early,offers,buys,matches,total,twice,multiple,skipped,first,visits,checks,histogram});
    if(early){
      assert.ok(source.includes("const histogram="+JSON.stringify(histogram)));
      const games=p=>n/histogram.reduce((s,num,k)=>s+num*(1-(1-p)**k),0);
      console.log({offer:games(.01),oneThird:games(.01/3)});
    }
  }
}
