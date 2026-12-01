import {database} from '../server/db';
import {telegramCall,TelegramError} from './api';
import {handleUpdate} from './bot';
const db=await database();let stop=false;
process.on('SIGTERM',()=>{stop=true;});process.on('SIGINT',()=>{stop=true;});
const me=await telegramCall('getMe',{}),webhook=await telegramCall('getWebhookInfo',{});
if(webhook.url)throw new Error('Bot has an existing webhook; refusing to replace it');
await db.query('UPDATE telegram_bot_state SET username=$1 WHERE id=1',[me.username]);
while(!stop){
 try{
  const state=(await db.query<{next_update:string}>('SELECT next_update FROM telegram_bot_state WHERE id=1')).rows[0];
  const updates=await telegramCall('getUpdates',{offset:Number(state.next_update),timeout:20,allowed_updates:['message','callback_query','widget_query']});
  for(const update of updates){
   if(!(await db.query('SELECT id FROM telegram_updates WHERE id=$1',[update.update_id])).rows.length){
    await handleUpdate(db,update,telegramCall);
    await db.query('INSERT INTO telegram_updates(id) VALUES($1) ON CONFLICT DO NOTHING',[update.update_id]);
   }
   await db.query('UPDATE telegram_bot_state SET next_update=$1 WHERE id=1',[update.update_id+1]);
  }
 }catch(error){console.error('Telegram polling error',error instanceof TelegramError?error.code:'internal');await new Promise(resolve=>setTimeout(resolve,3000));}
}
await db.close();
