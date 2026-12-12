import { androidEndpoint, dispatchOne, groupPreferences, validEndpoint, validateSubscription, type PushPayload, type Subscription, type PushRepository } from './core.ts';
export interface Gateway {
  origin: string; publicKey: string; workerSecret: string;
  webReady?: boolean;
  androidOrigin?: string;
  androidReady?: boolean;
  subscribeAndroid?(userId: string, endpoint: string, blocked: string[]): Promise<string>;
  authenticate(token: string): Promise<string | null>;
  save(userId: string, subscription: ReturnType<typeof validateSubscription>, groups: string[], blocked: string[]): Promise<string>;
  remove(userId: string, endpoint: string): Promise<void>;
  own(userId: string, endpoint: string): Promise<Subscription | null>;
  preferences(userId: string, endpoint: string, groups: string[], blocked: string[]): Promise<void>;
  send(subscription: Subscription, payload: PushPayload, ttl: number): Promise<number>;
  repo: PushRepository;
}
async function sameSecret(a: string,b: string) {
  const digest = (value: string) => crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  const [x,y] = await Promise.all([digest(a),digest(b)]);
  const aa = new Uint8Array(x), bb = new Uint8Array(y); let difference=0;
  for (let i=0;i<aa.length;i++) difference|=aa[i]^bb[i];
  return difference===0;
}
export function createHandler(gateway: Gateway) {
  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get('origin');
    const allowedOrigin = origin && (origin===gateway.origin || origin===gateway.androidOrigin) ? origin : null;
    const headers = {'content-type':'application/json','cache-control':'no-store',vary:'Origin',
      ...(allowedOrigin ? {'access-control-allow-origin':allowedOrigin,'access-control-allow-methods':'GET, POST, OPTIONS','access-control-allow-headers':'authorization, apikey, content-type'} : {})};
    const reply=(status: number,body: unknown)=>new Response(JSON.stringify(body),{status,headers});
    if (origin && !allowedOrigin) return reply(403,{error:'origin_not_allowed'});
    if (request.method==='OPTIONS') return new Response(null,{status:204,headers});
    if (request.method==='GET') return gateway.webReady===false ? reply(503,{error:'push_not_configured'}) : reply(200,{publicKey:gateway.publicKey});
    if (request.method!=='POST') return reply(405,{error:'method_not_allowed'});
    try {
      if (Number(request.headers.get('content-length')||0)>16384) return reply(413,{error:'request_too_large'});
      const text=await request.text(); if (new TextEncoder().encode(text).length>16384) return reply(413,{error:'request_too_large'});
      const body=JSON.parse(text);
      if (!body || typeof body !== 'object' || typeof body.action !== 'string') return reply(400,{error:'invalid_request'});
      if (body.action==='dispatch') {
        if (!gateway.workerSecret || !await sameSecret(request.headers.get('x-push-worker-secret')||'',gateway.workerSecret)) return reply(401,{error:'unauthorized_worker'});
        return reply(200,await dispatchOne(gateway.repo,gateway.send));
      }
      const token = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
      const userId = token ? await gateway.authenticate(token) : null;
      if (!userId) return reply(401,{error:'authentication_required'});
      if (body.action.startsWith('android-')) {
        if (origin && origin!==gateway.androidOrigin) return reply(403,{error:'origin_not_allowed'});
        if (!gateway.androidReady || !gateway.subscribeAndroid) return reply(503,{error:'android_push_not_configured'});
        const endpoint=androidEndpoint(body.token);
        if (body.action==='android-subscribe') {
          const id=await gateway.subscribeAndroid(userId,endpoint,groupPreferences(body.blockedIds||[]));
          return reply(200,{id,userId,subscribed:true,ok:true});
        }
        if (body.action==='android-unsubscribe') {
          await gateway.remove(userId,endpoint);return reply(200,{subscribed:false,ok:true});
        }
        if (body.action==='android-preferences') {
          await gateway.preferences(userId,endpoint,[],groupPreferences(body.blockedIds||[]));
          return reply(200,{updated:true,ok:true});
        }
        if (body.action==='android-status' || body.action==='android-test') {
          const subscription=await gateway.own(userId,endpoint);
          if (body.action==='android-status') return reply(200,{subscribed:!!subscription,userId});
          if (!subscription) return reply(404,{error:'subscription_not_found'});
          const now=Date.now();
          const status=await gateway.send(subscription,{type:'test',eventId:crypto.randomUUID(),eventAt:now,title:'Bildirim denemesi',body:'Android bildirim gönderimi çalışıyor.',expiresAt:now+60000},60);
          if (status===410) await gateway.repo.removeSubscription(subscription.id);
          return reply(status>=200&&status<300?200:502,{accepted:status>=200&&status<300});
        }
        return reply(400,{error:'unknown_action'});
      }
      if (gateway.webReady===false) return reply(503,{error:'push_not_configured'});
      if (body.action==='subscribe') {
        const subscription = validateSubscription(body.subscription);
        const id = await gateway.save(userId,subscription,groupPreferences(body.groupIds || []),groupPreferences(body.blockedIds || []));
        return reply(200,{id,userId,subscribed:true});
      }
      if (body.action==='unsubscribe') {
        if (!validEndpoint(body.endpoint)) return reply(400,{error:'invalid_endpoint'});
        await gateway.remove(userId,body.endpoint); return reply(200,{subscribed:false});
      }
      if (body.action==='preferences') {
        if (!validEndpoint(body.endpoint)) return reply(400,{error:'invalid_endpoint'});
        await gateway.preferences(userId,body.endpoint,groupPreferences(body.groupIds||[]),groupPreferences(body.blockedIds||[])); return reply(200,{updated:true});
      }
      if (body.action==='status') {
        if (!validEndpoint(body.endpoint)) return reply(400,{error:'invalid_endpoint'});
        const subscription=await gateway.own(userId,body.endpoint);
        return reply(200,{subscribed:!!subscription,userId});
      }
      if (body.action==='test') {
        if (!validEndpoint(body.endpoint)) return reply(400,{error:'invalid_endpoint'});
        const subscription=await gateway.own(userId,body.endpoint);
        if (!subscription) return reply(404,{error:'subscription_not_found'});
        const status=await gateway.send(subscription,{type:'message',eventId:crypto.randomUUID(),eventAt:Date.now(),title:'Bildirim denemesi',body:'Web Push gönderimi çalışıyor.',chatId:'global',expiresAt:Date.now()+60000},60);
        return reply(status>=200&&status<300?200:502,{accepted:status>=200&&status<300});
      }
      return reply(400,{error:'unknown_action'});
    } catch (error) {
      const message=error instanceof Error?error.message:'';
      if (message==='subscription_owned_by_another_user') return reply(409,{error:message});
      if (message==='subscription_limit') return reply(429,{error:message});
      if (error instanceof SyntaxError || message.startsWith('invalid_')) return reply(400,{error:'invalid_request'});
      console.error('Push request failed'); return reply(503,{error:'push_service_unavailable'});
    }
  };
}
