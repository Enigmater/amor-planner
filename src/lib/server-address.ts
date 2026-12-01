export const defaultServerAddress='planner.amoraura.ru';
export function serverOrigin(value:string){
 const raw=value.trim();if(!raw||/\s/.test(raw))throw new Error('Укажите адрес сервера');
 let url:URL;try{url=new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(raw)?raw:'https://'+raw);}catch{throw new Error('Некорректный адрес сервера');}
 if(!['https:','http:'].includes(url.protocol)||!url.hostname||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw new Error('Укажите только домен или адрес сервера без пути');
 return url.origin;
}
