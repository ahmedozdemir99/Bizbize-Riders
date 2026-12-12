import {readFile} from 'node:fs/promises';
import {mintInvite} from '../src/invites';

async function main(){
  const key=(process.env.RIDERS_INVITE_SIGNING_KEY ||
    (process.env.RIDERS_SIGNING_KEY_FILE?await readFile(process.env.RIDERS_SIGNING_KEY_FILE,'utf8'):'')).trim();
  const minutes=Number(process.argv[2]||'30');
  if(!Number.isInteger(minutes)||minutes<1||minutes>1440)throw Error();
  const invite=await mintInvite(key,Date.now()+minutes*60_000);
  // Only a single end-user invite is written, never the issuer key.
  process.stdout.write(invite+'\n');
}
main().catch(()=>{process.stderr.write('Invite generation failed: configure the private signing key and a TTL of 1–1440 minutes.\n');process.exitCode=1;});
