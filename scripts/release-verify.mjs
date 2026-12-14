import {spawnSync} from 'node:child_process';

const steps=[
  ['npm',['run','typecheck']],
  ['npm',['run','build']],
  ['node',['--test','tests/core.test.mjs']],
  ['npm',['run','container:test']],
  ['npm',['run','license:test']],
  ['npm',['run','phase18:check']],
  ['npm',['run','phase19:check']],
  ['npm',['run','phase20:check']],
  ['npm',['run','v1152:check']],
  ['npm',['run','v1153:check']],
  ['npm',['run','v1154:check']],
  ['npm',['run','v1155:check']],
  ['npm',['run','v1155:stress']],
  ['npm',['run','security:check']],
  ['npm',['run','security:v2:check']],
  ['npm',['run','teacher:check']],
  ['npm',['run','desktop:check']],
  ['npm',['run','native:check']],
  ['node',['scripts/release-gate.mjs']],
];
for(const [cmd,args] of steps){
  console.log(`\n===== RELEASE VERIFY: ${cmd} ${args.join(' ')} =====`);
  const shell=process.platform==='win32';
  const result=spawnSync(cmd,args,{stdio:'inherit',shell});
  if(result.status!==0){console.error(`\nRELEASE VERIFY BLOCKED at: ${cmd} ${args.join(' ')}`);process.exit(result.status??1);}
}
console.log('\nRELEASE VERIFY: PASS — all automated release gates succeeded.');
