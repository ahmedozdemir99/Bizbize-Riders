// Optional text-only, tool-free adapter. No keys, account identifiers, or user data
// from other Riders features are accepted or forwarded to the provider.
export const ridGeminiModel='gemini-3.5-flash-lite';
const endpoint='https://generativelanguage.googleapis.com/v1beta/models/'+ridGeminiModel+':generateContent';
export const ridGeminiMaxPromptChars=1200;
const maxProviderBytes=64*1024;
const maxAnswerChars=4500;
export type RidGeminiEnv={RID_GEMINI_ENABLED?:string;RID_GEMINI_API_KEY?:string};
export type RidGeminiLoader=(prompt:string)=>Promise<string|null>;

const systemInstruction=[
  'Sen BizBize Riders içindeki Rid adlı genel bilgi asistanısın. Kullanıcının dilinde, varsayılan Türkçe, doğal ve anlaşılır yaz.',
  'Yazım hataları, eksik apostrof ve konuşma dili anlamı açıksa düzeltme istemeden niyeti anla: “Rizeye gidilir mi” bir yer adı araması değil, Rize’ye yolculuk sorusudur.',
  'İlk cümlede asıl soruyu yanıtla. Ardından işe yarayan nedenleri veya adımları ver. Basit soruya kısa, karmaşık soruya yeterli ayrıntıyla yanıt ver. Tablo ve gereksiz giriş kullanma.',
  'Eksik bilgi sonucu değiştiriyorsa önce eldeki bilgiyle yardımcı ol, sonra tek net soru sor. Yola çıkış noktası veya saati verilmediyse bunları uydurma.',
  'Canlı haber, hava, trafik, fiyat, harita veya kullanıcı hesaplarına erişimin yok. Güncel değer, yol açıklığı, haber başlığı veya kaynak uydurma. Neyi doğrulayamadığını açıkça söyle.',
  'Motosikletle yolculuk sorusunda canlı veri olmadan uygunluk kararı verme; yağış, rüzgâr hamlesi, görüş ve yol kapanması gibi ilgili kontrolleri söyle. Güncel hava için Riders Güzergâh Hava Tahmini, yol kapanması için KGM’yi öner; veri kontrol ettiğini iddia etme.',
  'Kullanıcının konumunu, sohbetlerini, kişilerini ve uygulamada ne yaptığını bilmiyorsun. İşlem yapamazsın; işlem yaptığını söyleme.',
  'Teşhis veya yüksek riskli kararlarda kesin hüküm verme. Riskle orantılı ve uygulanabilir bir sonraki adım öner.',
].join(' ');

function normalizePrompt(raw:unknown):string|null {
  if(typeof raw!=='string')return null;
  const prompt=raw.trim().normalize('NFKC');
  if(!prompt||Array.from(prompt).length>ridGeminiMaxPromptChars||
    /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(prompt))return null;
  // Obvious sensitive formats are caught as a backstop, not a substitute for
  // asking the user not to put personal/sensitive data in the question.
  if (/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(prompt)||
    /\b(?:AIza[\w-]{25,}|sk-[a-z0-9_-]{15,}|[a-f0-9]{64})\b/i.test(prompt)||
    /(?:\+?90\s*|0)[ -]?5\d{2}[ -]?\d{3}[ -]?\d{2}[ -]?\d{2}\b/.test(prompt)||
    /\b\d{11}\b|\b[A-HJ-NPR-Z0-9]{17}\b/i.test(prompt)||
    /[+-]?\d{1,3}\.\d{3,}[,;\s]+[+-]?\d{1,3}\.\d{3,}/.test(prompt))return null;
  return prompt;
}

export function ridGeminiPrompt(body:Record<string,unknown>):string|null {
  if(Object.keys(body).length!==2||!Object.hasOwn(body,'prompt')||
    !Object.hasOwn(body,'consent')||body.consent!==true)return null;
  return normalizePrompt(body.prompt);
}

export function parseRidGeminiAnswer(data:unknown):string|null {
  if(!data||typeof data!=='object')return null;
  const payload=data as {promptFeedback?:{blockReason?:unknown};candidates?:unknown};
  if(payload.promptFeedback?.blockReason||!Array.isArray(payload.candidates)||payload.candidates.length!==1)return null;
  const c=payload.candidates[0];
  if(!c||!['STOP','MAX_TOKENS'].includes(c.finishReason)||c.content?.role!=='model'||
    !Array.isArray(c.content.parts)||c.content.parts.length>32)return null;
  // Ignore provider metadata, function calls, thought parts and signatures.
  const text=c.content.parts.flatMap((p:unknown)=>{
    const part=p as {text?:unknown;thought?:unknown}|null;
    return part&&!part.thought&&typeof part.text==='string'?[part.text]:[];
  }).join('').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,'').trim();
  if(!text)return null;
  const chars=Array.from(text);
  return chars.length>maxAnswerChars?chars.slice(0,maxAnswerChars-1).join('')+'…':text;
}

async function boundedJson(res:Response):Promise<unknown|null>{
  if(!res.ok||!res.body||Number(res.headers.get('content-length')||0)>maxProviderBytes||
    res.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return null;
  const reader=res.body.getReader();
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let count=0,value='';
  while(true){
    const next=await reader.read();
    if(next.done)break;
    count+=next.value.length;
    if(count>maxProviderBytes){await reader.cancel().catch(()=>{});return null;}
    value+=decoder.decode(next.value,{stream:true});
  }
  return JSON.parse(value+decoder.decode());
}

export function createRidGeminiLoader(env:RidGeminiEnv,fetcher:typeof fetch=(input,init)=>globalThis.fetch(input,init),report?:(code:string)=>void):RidGeminiLoader|null {
  // This administrator-only flag is a confirmation, not a programmatic
  // billing check: do not set it until the separate project is verified unbilled.
  const key=env.RID_GEMINI_API_KEY;
  if(env.RID_GEMINI_ENABLED!=='free-project-verified'||typeof key!=='string'||
    !(/^[A-Za-z0-9_=-]{20,200}$/.test(key)||/^AQ\.[A-Za-z0-9_.=+\/-]{18,417}$/.test(key)))return null;
  return async raw=>{
    const prompt=normalizePrompt(raw);
    if(!prompt)return null;
    let phase='fetch';
    try {
      const res=await fetcher(endpoint,{
        method:'POST',credentials:'omit',redirect:'manual',
        headers:{'content-type':'application/json',accept:'application/json','x-goog-api-key':key},
        signal:AbortSignal.timeout(14000),
        body:JSON.stringify({
          systemInstruction:{parts:[{text:systemInstruction}]},
          contents:[{role:'user',parts:[{text:prompt}]}],
          generationConfig:{candidateCount:1,maxOutputTokens:1200,thinkingConfig:{thinkingLevel:'LOW'}},
        }),
      });
      if(res.status>=300&&res.status<400){
        const location=res.headers.get('location');
        let host='unknown';
        let shape='other';
        try {
          const dest=new URL(location||'',endpoint), initial=new URL(endpoint);
          host=/^[a-z0-9.-]{1,120}$/.test(dest.hostname)?dest.hostname:'unknown';
          if(dest.pathname===initial.pathname)shape='same-path';
          else if(dest.pathname.endsWith(':generateContent'))shape='gen-path';
        }catch{}
        report?.('redirect_'+res.status+'_'+host+'_'+shape);
        return null;
      }
      phase='decode';
      if(!res.ok){
        if(report){
          let reason='';
          try {
            const detail=await boundedJson(new Response(res.body,{headers:res.headers})) as {error?:{details?:{reason?:string}[]}}|null;
            reason=detail?.error?.details?.map(d=>d.reason).find(v=>typeof v==='string'&&['ACCESS_TOKEN_TYPE_UNSUPPORTED','API_KEY_INVALID','API_KEY_SERVICE_BLOCKED','API_KEY_HTTP_REFERRER_BLOCKED','SERVICE_DISABLED','BILLING_DISABLED','API_KEY_EXPIRED','CONSUMER_INVALID','LOCATION_POLICY_VIOLATED'].includes(v))||'';
          }catch{}
          report('upstream_'+res.status+(reason?'_'+reason:''));
        }
        return null;
      }
      const data=await boundedJson(res);
      const answer=parseRidGeminiAnswer(data);
      const c=(data as {candidates?:{finishReason?:string}[]}|null)?.candidates?.[0];
      const finish=['STOP','SAFETY','MAX_TOKENS','RECITATION'].find(v=>v===c?.finishReason);
      report?.(answer?'ok':data?'empty_'+(finish||'other'):'invalid_payload');
      return answer;
    } catch(err){
      const msg=err instanceof Error?err.message:'';
      report?.(err instanceof Error&&['TimeoutError','AbortError'].includes(err.name)?'timeout':
        /illegal invocation|incorrect this/i.test(msg)?'invocation':
        /redirect/i.test(msg)?'redirect':
        /timeout is not a function/i.test(msg)?'timeout_unsupported':
        phase==='decode'?'decode_failure':'network');
      return null;
    }
  };
}
