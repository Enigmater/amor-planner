import {taskMessageContent} from '../server/messages';
import type {TaskActionResult} from './actions';
import {TelegramError,type TelegramCall} from './api';
export async function editActionMessage(call:TelegramCall,message:{chat:{id:string|number};message_id:number},result:TaskActionResult){
 try{
  await call('editMessageText',{chat_id:message.chat.id,message_id:message.message_id,...taskMessageContent(result.task,result.taskId,result.status),reply_markup:{inline_keyboard:[]}});
  return true;
 }catch(error){
  if(error instanceof TelegramError&&error.code===400){
   if(error.description.toLowerCase().includes('message is not modified'))return true;
   return false;
  }
  throw error;
 }
}
