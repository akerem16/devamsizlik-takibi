// Cloudflare girişi. Statik dosyaları ASSETS verir, burası yalnız /api/push isteklerine bakar.
import { DurableObject } from 'cloudflare:workers';
import { hub, sqlStore } from './push.js';

const SITE = 'https://devamsizlik.nohusiber.com';

export class Push extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const { storage } = ctx;
    this.hub = hub({
      store: sqlStore(storage.sql), site: SITE,
      alarm: async at => {
        const cur = await storage.getAlarm();
        if (at == null) { if (cur != null) await storage.deleteAlarm(); } else if (cur !== at) await storage.setAlarm(at);
      },
    });
  }
  fetch(request) { return this.hub.handle(request); }
  alarm() { return this.hub.tick(); }
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/api/push') return env.ASSETS.fetch(request);
    try {
      const push = env.PUSH.jurisdiction('eu'); // kayıtlar Avrupa Birliği'nde kalır
      return await push.get(push.idFromName('push')).fetch(request);
    } catch (e) {
      console.error(e);
      return Response.json({ error: 'server', detail: String(e?.message || e).slice(0, 300) }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
    }
  },
};
