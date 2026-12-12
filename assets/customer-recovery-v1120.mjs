// V11.20: no contact details, query parameters or credentials are carried in post-login redirects.
export function safeAccountReturn1120(value,fallback='/my-account'){
 if(typeof value!=='string'||!value.startsWith('/')||value.startsWith('//')||/[\\\u0000-\u001f\u007f]/.test(value))return fallback;
 try{const u=new URL(value,'https://rosiedazzlers.ca');if(u.origin!=='https://rosiedazzlers.ca'||u.username||u.password||/%(?:2f|5c|00|0a|0d)/i.test(u.pathname))return fallback;
 return u.pathname;}catch{return fallback;}
}
export const recoveryCopy1120='If an eligible account exists and email delivery is available, reset instructions will be requested. Check your inbox and spam folder. Delivery is not confirmed here. If nothing arrives, use private account help.';
export function beginRecovery1120(form){if(form.getAttribute('aria-busy')==='true')return false;form.setAttribute('aria-busy','true');for(const b of form.querySelectorAll('button[type="submit"]'))b.disabled=true;return true;}
export function endRecovery1120(form,completed=false){form.setAttribute('aria-busy','false');for(const b of form.querySelectorAll('button[type="submit"]'))b.disabled=completed;}
