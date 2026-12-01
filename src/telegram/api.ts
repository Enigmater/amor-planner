export class TelegramError extends Error {
 constructor(public code:number,public retryAfter=0,public description=''){super('Telegram API error '+code);}
}
export type TelegramCall=(method:string,params:Record<string,unknown>)=>Promise<any>;
export const telegramCall:TelegramCall=async(method,params)=>{
 const token=process.env.TELEGRAM_BOT_TOKEN;if(!token)throw new TelegramError(0);
 let response:Response;
 try{response=await fetch(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(params),signal:AbortSignal.timeout(method==='getUpdates'?35000:15000)});}catch{throw new TelegramError(0);}
 let data;try{data=await response.json();}catch{throw new TelegramError(0);}
 if(!data.ok)throw new TelegramError(data.error_code||response.status,data.parameters?.retry_after||0,String(data.description||'').slice(0,300));
 return data.result;
};
export function chunks(text:string){
 const result:string[]=[];let current='';
 for(const char of text){if(current.length+char.length>3500){result.push(current);current='';}current+=char;}
 if(current)result.push(current);return result;
}
