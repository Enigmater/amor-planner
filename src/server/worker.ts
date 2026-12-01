import {database} from './db';
import {scheduleOwner} from './scheduler';
import {deliver} from '../telegram/delivery';
import {telegramCall} from '../telegram/api';
const db=await database();
let stopping=false;
process.on('SIGTERM',()=>{stopping=true;});process.on('SIGINT',()=>{stopping=true;});
while(!stopping){
 const owners=(await db.query<{id:string}>('SELECT id FROM users ORDER BY id')).rows;
 for(const owner of owners){try{await scheduleOwner(db,owner.id);}catch(error){console.error('Schedule failed',owner.id,error);}}
 if(process.env.TELEGRAM_BOT_TOKEN)try{await deliver(db,telegramCall);}catch{console.error('Telegram delivery pass failed');}
 if(process.argv.includes('--once'))break;
 await new Promise<void>(resolve=>{
  const stop=()=>{clearTimeout(timer);resolve();};
  const timer=setTimeout(()=>{process.off('SIGTERM',stop);resolve();},30000);
  process.once('SIGTERM',stop);
 });
}
await db.close();
