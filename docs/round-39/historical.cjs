'use strict';
// Read-only bridge to the same frozen helpers and control run used by review.cjs.
const fs = require('node:fs');
const source = fs
  .readFileSync(require.resolve('../round-38/board.html'), 'utf8')
  .split('<script>')[1]
  .split('</script>')[0];
function part(a, b) {
  const start = source.indexOf(a),
    end = source.indexOf(b, start);
  if (start < 0 || end < start) throw Error('Snapshot marker missing: ' + a);
  return source.slice(start, end);
}
const code =
  source.split('const star=')[0] +
  part('function layout()', 'function restart()') +
  part('function sampleDecisions(', '// Match length estimates') +
  part('const layoutFigures=', 'let trialPlan=');
const create = new Function(
  'settings',
  code +
    `
  rules=settings; layout(); actors.push("6a","6b");
  return {aboard,rules,boards,kinds,rotateSpace,nearest,openingSites,initialSites,levers,stops,
    drawItems,drawReward,goods,shelfCount,isRare,signalSites,coinMultiplier,creditAllowed,encounterDeck,playVisit,rescueVisit,rollVisit,vaultTrial,payout,
    tricks,dealBoss,revealOther,auctionPool,weightedIndex,legalExchange,presets,stockFor,hostPlan,sampleDecisions,simulate,awardData,awardOrder,finaleResult}
`,
);
const cache = new Map();
module.exports = function historical(rounds) {
  if (!cache.has(rounds))
    cache.set(
      rounds,
      create({
        bossSite: 'p37',
        avoid: 3,
        rounds,
        price: 15,
        start: 15,
        rise: 2,
        gain: 3,
        loss: 3,
        luck: 2,
        policy: 2,
        takeStar: 3,
        stake: 2,
        scale: 'gradual',
        edge: 0.02,
        second: true,
        finalRate: 0,
        leader: 'all',
        credit: 2,
        profile: 0,
        targetLeader: false,
        press: 'both',
        switchPick: true,
        spacing: 'C',
      }),
    );
  return cache.get(rounds);
};
