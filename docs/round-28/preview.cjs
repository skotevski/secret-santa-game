// Measure the next-star preview in completed races and identify early arrivals on layout C.
const fs=require('node:fs'), assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'board.html'),'utf8').split('<script>')[1].split('</script>')[0];
const part=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const engine=source.split('const star=')[0]+part('function layout()', 'function restart()')+
  part('function sampleDecisions(', 'function estimateTime()')+part('const layoutFigures=', 'let trialPlan=');
new Function('assert',engine+'\n('+compare.toString()+')()')(assert);

function compare(){
rules={bossSite:"p37",avoid:3,rounds:20,price:15,start:15,rise:2,gain:3,loss:3,luck:2,policy:2,takeStar:3,stake:2,scale:'gradual',edge:.02,second:true,finalRate:0,leader:'all',credit:2,profile:0,targetLeader:false,press:'both',switchPick:true};

  rules.spacing='C';
  layout();
  const n=3000;
  for(const radius of [3,4,5,6,9,99]){
    let bought=0,full=0,immediate=0,hidden=0,occupied=0,viable=0,matches=0,previewTurns=0;
    for(let seed=1;seed<=n;seed++){
      const game=simulate(seed,radius,sampleDecisions(seed),{},2);
      let started=0,shown=game[0].preview?0:null,any=false;
      for(let t=1;t<game.length;t++){
        const f=game[t];
        if(game[t-1].preview)previewTurns++;
        for(const check of f.starChecks){
          if(check.short)continue;
          bought++;
          if(shown===started)immediate++;
          if(shown===null)hidden++;
          if(shown!==null&&t-shown>=10)full++;
          started=t;
          const s=f.steps[check.step-1];
          shown=s.preview?t:null;
          const riders=s.pos.map((v,i)=>v===s.now?i:-1).filter(i=>i>=0);
          if(riders.length)occupied++;
          // Exclude subsequent purchases on this turn, and stop when another player buys it.
          if(f.starChecks.some(c=>c.step>check.step&&!c.short))continue;
          for(let u=t+1;u<=t+10&&u<game.length;u++){
            const p=game[u].p;
            if(riders.includes(p)&&game[u-1].coins[p>>1]>=game[u-1].price){
              viable++;any=true;break
            }
            if(game[u].claim)break
          }
        }
        if(shown===null&&f.preview)shown=t;
      }
      if(any)matches++;
    }
    console.log({radius,bought,full,immediate,hidden,occupied,viable,matches,previewTurns});
  }
}
