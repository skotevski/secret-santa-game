// Compare teammate spacing and opening distances using the same match seeds.
const fs=require('node:fs'), assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'board.html'),'utf8').split('<script>')[1].split('</script>')[0];
const part=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const engine=source.split('const star=')[0]+part('function layout()', 'function restart()')+
  part('function sampleDecisions(', 'function estimateTime()')+part('const layoutFigures=', 'let trialPlan=');
new Function('assert','source',engine+'\n('+compare.toString()+')()')(assert,source);

function compare(){
rules={bossSite:"p37",avoid:3,rounds:20,price:15,start:15,rise:2,gain:3,loss:3,luck:2,policy:2,takeStar:3,stake:2,scale:'gradual',edge:.02,second:true,finalRate:0,leader:'all',credit:2,profile:0,targetLeader:false,press:'both',switchPick:true};
  rules.spacing='C';layout();
  for(const splitTurns of [false,true]){
    rules.splitTurns=splitTurns;
    const first=[0,0,0,0,0],stars=[0,0,0,0,0],wins=[0,0,0,0,0];
    let ties=0; const groups={};
    for(let seed=1;seed<=3000;seed++){
      const g=simulate(seed,4,sampleDecisions(seed),{},2);
      const sale=g.find(f=>f.claim);
      if(sale){
        first[sale.p>>1]++;
        const d=boards[0].dist.start[g[0].now],group=groups[d]??={n:0,first:0,last:0,soldBy10:0};
        group.n++;
        if((sale.p>>1)===0)group.first++;
        if((sale.p>>1)===4)group.last++;
        if(g.indexOf(sale)<=10)group.soldBy10++;
      }
      const {scores,coins}=g.at(-1);
      const best=Math.max(...scores);
      const rich=Math.max(...coins.filter((c,i)=>scores[i]===best));
      const top=[];
      scores.forEach((v,i)=>{
        stars[i]+=v;
        if(v===best&&coins[i]===rich)top.push(i)
      });
      if(top.length===1)wins[top[0]]++;else ties++;
      for(let i=1;i<=200;i+=10)assert.equal(new Set(g.slice(i,i+10).map(f=>f.p)).size,10);
    }
    if(!splitTurns)console.log(groups);
    console.log({splitTurns,first,stars,wins,ties})
  }
}
