// Keep a single gzip blob. The URL already contains the hash of the uncompressed
// GLB, so changing the app bundle or the server's gzip settings doesn't expire it.
const dbName='zhyz-map',storeName='models';

function access(key,blob){
 return new Promise((resolve,reject)=>{
    let db,tx,done=false;
    const timer=setTimeout(()=>finish(false),blob?15000:1500);
    function finish(ok,result){
       if(done)return;
       done=true;clearTimeout(timer);
       if(!ok&&tx)try{tx.abort()}catch{}
       db?.close();
       if(ok)resolve(result);else reject(new Error('Map storage unavailable'))
    }
    let open;
    try{open=indexedDB.open(dbName,1)}catch{return finish(false)}
    open.onblocked=open.onerror=()=>finish(false);
    open.onupgradeneeded=()=>open.result.createObjectStore(storeName);
    open.onsuccess=()=>{
       db=open.result;
       if(done){db.close();return}
       db.onversionchange=()=>db.close();
       try{
          tx=db.transaction(storeName,blob?'readwrite':'readonly');
          tx.onabort=()=>finish(false);
          const store=tx.objectStore(storeName);
          // A quota failure rolls back both operations, preserving the old map.
          if(blob)store.clear();
          const req=blob?store.put(blob,key):store.get(key);
          tx.oncomplete=()=>finish(true,req.result)
       }catch{finish(false)}
    }
 })
}

async function matches(blob,bytes,crc){
 if(!(blob instanceof Blob)||blob.size<18||blob.size>bytes)return false;
 // The gzip trailer carries the CRC and original size. DecompressionStream
 // then verifies that the compressed data actually matches this trailer.
 const end=new DataView(await blob.slice(-8).arrayBuffer());
 return end.getUint32(0,true)===crc&&end.getUint32(4,true)===bytes
}

async function save(url,buffer,crc){
 // Feed bounded views to the compressor. Avoid a second full-size GLB copy.
 let offset=0;
 const stream=new ReadableStream({
    pull(controller){
       if(offset===buffer.byteLength)return controller.close();
       const length=Math.min(256*1024,buffer.byteLength-offset);
       controller.enqueue(new Uint8Array(buffer,offset,length));
       offset+=length
    }
 });
 const gzip=stream.pipeThrough(new CompressionStream('gzip'));
 const blob=await new Response(gzip).blob();
 if(await matches(blob,buffer.byteLength,crc))await access(url,blob)
}

async function unpack(stream,size,announce,source){
 const reader=stream.getReader(),data=new Uint8Array(size);
 let count=0,last=-1;
 try{
    for(;;){
       const {done,value}=await reader.read();
       if(done)break;
       data.set(value,count);count+=value.byteLength;
       const percent=Math.floor(count/size*100);
       if(percent!==last){last=percent;announce(source+'　'+percent+'%',percent*.85)}
    }
 }catch(e){reader.cancel().catch(()=>{});throw e}
 const header=new DataView(data.buffer);
 if(count!==size||header.getUint32(0,true)!==0x46546c67||
    header.getUint32(4,true)!==2||header.getUint32(8,true)!==size)throw Error('Invalid GLB');
 return data.buffer
}

function transientStatus(status){
 return status===408||status===429||status>=500
}

export async function fetchWithRetry(url,size,announce,options={}){
 const {maxAttempts=3,baseDelayMs=800,fetchImpl=fetch,sleep=ms=>new Promise(r=>setTimeout(r,ms))}=options;
 let lastError;
 for(let attempt=1;attempt<=maxAttempts;attempt++){
    try{
       const response=await fetchImpl(url);
       if(!response.ok){
          const error=new Error('Model HTTP '+response.status);
          error.retryable=transientStatus(response.status);
          throw error
       }
       return await unpack(response.body,size,announce,'正在载入校园')
    }catch(error){
       lastError=error;
       const invalid=error?.message==='Invalid GLB';
       const retryable=!invalid&&error?.retryable!==false;
       if(!retryable||attempt>=maxAttempts)throw error;
       announce('载入中断，正在重试（'+(attempt+1)+'/'+maxAttempts+'）…',0);
       await sleep(baseDelayMs*2**(attempt-1))
    }
 }
 throw lastError
}

export async function loadPublicMap(dataset,announce,options){
 const url=dataset.model,size=Number(dataset.bytes),crc=Number(dataset.crc);
 let writable=false;
 if(typeof DecompressionStream==='function'&&Number.isInteger(crc)){
    try{
       const blob=await access(url);
       writable=typeof CompressionStream==='function';
       if(await matches(blob,size,crc)){
          const decoded=blob.stream().pipeThrough(new DecompressionStream('gzip'));
          return await unpack(decoded,size,announce,'正在读取本地地图')
       }
    }catch{
       // Private browsing, storage eviction or a damaged blob: use HTTP below.
    }
 }
 announce('正在载入校园…',0);
 const buffer=await fetchWithRetry(url,size,announce,options);
 // Fetch transparently decodes gzip. Recompress locally without a second
 // request and never wait for the write before rendering the scene.
 if(writable)save(url,buffer,crc).catch(()=>{});
 return buffer
}
