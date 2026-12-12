'use strict';
// Besos y abrazos no se bloquean por sí mismos. Solo las categorías indicadas
// retienen contenido; ante una respuesta incompleta o una falla nunca se publica.
const categories = ['sexual','violence/graphic','violence','harassment/threatening','hate/threatening','self-harm'];
async function review(input, options={}) {
 const key=options.key===undefined?process.env.OPENAI_API_KEY:options.key;
 if(!key)return {state:'pending',reason:'Filtro automático sin configurar'};
 try {
  const response=await (options.fetch||fetch)('https://api.openai.com/v1/moderations',{
   method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
   body:JSON.stringify({model:'omni-moderation-latest',input}),signal:AbortSignal.timeout(15000)
  });
  if(!response.ok)throw Error('unavailable');
  const result=(await response.json()).results?.[0];
  if(!result?.categories||categories.some(c=>typeof result.categories[c]!=='boolean'))throw Error('invalid');
  const held=categories.filter(c=>result.categories[c]);
  return held.length?{state:'pending',reason:'Revisar contenido: '+held.join(', ')}:{state:'approved',reason:'Aprobación automática'};
 } catch {return {state:'pending',reason:'No se pudo analizar; requiere revisión manual'}}
}
module.exports={review};
