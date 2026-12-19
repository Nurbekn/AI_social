import { Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { createServer, type Server } from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { InstagramCommunityService } from './instagram-community.service';
@Injectable()
export class ZernioWebhookService implements OnApplicationBootstrap, OnModuleDestroy {
 private server?: Server;
 constructor(private readonly community: InstagramCommunityService) {}
 onApplicationBootstrap() {
  const secret=process.env.ZERNIO_WEBHOOK_SECRET; if(!secret||secret.length<32)return;
  this.server=createServer(async(req,res)=>{if(req.method!=='POST'||req.url!=='/webhooks/zernio'){res.writeHead(404).end();return;}try{const chunks:Buffer[]=[];let length=0;for await(const chunk of req){const buffer=Buffer.from(chunk);length+=buffer.length;if(length>256*1024){res.writeHead(413).end();return;}chunks.push(buffer);}const raw=Buffer.concat(chunks);const signature=req.headers['x-zernio-signature'];if(typeof signature!=='string'||!/^[a-f0-9]{64}$/i.test(signature)){res.writeHead(401).end();return;}const expected=createHmac('sha256',secret).update(raw).digest();if(!timingSafeEqual(expected,Buffer.from(signature,'hex'))){res.writeHead(401).end();return;}let event:unknown;try{event=JSON.parse(raw.toString('utf8'));}catch{res.writeHead(400).end();return;}await this.community.acceptEvent(event);res.writeHead(204).end();void this.community.tick();}catch{if(!res.headersSent)res.writeHead(503).end();}});
  this.server.requestTimeout=10000;this.server.headersTimeout=10000;this.server.on('error',()=>console.error('Zernio webhook receiver failed'));const rawPort=Number(process.env.ZERNIO_WEBHOOK_PORT);const port=Number.isInteger(rawPort)&&rawPort>0&&rawPort<=65535?rawPort:3001;this.server.listen(port,'127.0.0.1');
 }
 onModuleDestroy(){this.server?.close();}
}
