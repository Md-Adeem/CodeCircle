export class PasswordWorkBusyError extends Error {
 constructor(){super('Password work temporarily unavailable');this.name='PasswordWorkBusyError';}
}
// Limits submitted scrypt operations (including work queued inside libuv).
export class PasswordWorkQueue {
 private active=0;
 private pending:Array<()=>void>=[];
 private readonly concurrency:number;
 private readonly capacity:number;
 private readonly maxWaitMs:number;
 constructor(concurrency=4,capacity=64,maxWaitMs=15000){
  if(!Number.isInteger(concurrency)||concurrency<1||!Number.isInteger(capacity)||capacity<0||!Number.isFinite(maxWaitMs)||maxWaitMs<=0)throw new Error('Invalid password work queue');
  this.concurrency=concurrency;this.capacity=capacity;this.maxWaitMs=maxWaitMs;
 }
 run<T>(job:()=>Promise<T>):Promise<T>{
  return new Promise<T>((resolve,reject)=>{
   let timer:ReturnType<typeof setTimeout>|undefined;
   const start=()=>{
    if(timer)clearTimeout(timer);
    this.active++;
    Promise.resolve().then(job).then(resolve,reject).finally(()=>{
     this.active--;
     this.pending.shift()?.();
    });
   };
   if(this.active<this.concurrency){start();return;}
   if(this.pending.length>=this.capacity){reject(new PasswordWorkBusyError());return;}
   this.pending.push(start);
   timer=setTimeout(()=>{
    const index=this.pending.indexOf(start);
    if(index!==-1){this.pending.splice(index,1);reject(new PasswordWorkBusyError());}
   },this.maxWaitMs);
  });
 }
}
export const passwordWork=new PasswordWorkQueue();
