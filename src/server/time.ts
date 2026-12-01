export function localDateTime(instant:Date,zone:string){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(instant);
 const get=(type:string)=>parts.find(p=>p.type===type)!.value;
 return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}
export function addDays(date:string,n:number){return new Date(Date.parse(date+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);}
export function shiftDate(date:string,n:number,unit:string){
 if(unit==='day'||unit==='week')return addDays(date,n*(unit==='week'?7:1));
 const [year,month,day]=date.split('-').map(Number);
 const target=new Date(Date.UTC(year,month-1+(unit==='month'?n:12*n),1,12));
 const last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();
 target.setUTCDate(Math.min(day,last));return target.toISOString().slice(0,10);
}
// Choose the first instant in a fold and the first valid minute after a DST gap.
export function toInstant(date:string,time:string,zone:string){
 const local=date+'T'+(time||'09:00'), nominal=Date.parse(local+':00Z');
 const offsets=new Set<number>();
 for(const delta of [-2,-1,0,1,2]){
  const sample=new Date(nominal+delta*86400000);
  offsets.add(Date.parse(localDateTime(sample,zone)+':00Z')-sample.getTime());
 }
 const exact=[...offsets].map(offset=>new Date(nominal-offset)).filter(d=>localDateTime(d,zone)===local).sort((a,b)=>+a-+b);
 if(exact.length)return exact[0];
 const candidates=[...offsets].map(offset=>nominal-offset);
 for(let t=Math.min(...candidates)-3600000;t<=Math.max(...candidates)+3600000;t+=60000){
  const d=new Date(t);if(localDateTime(d,zone)>=local)return d;
 }
 throw new Error('Cannot resolve local time');
}
