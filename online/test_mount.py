"""Exercise the appearance extension including a broom-only peer."""
import asyncio
import json
import os
os.environ["CAMPUS_ORIGINS"]="http://127.0.0.1"
from websockets.asyncio.client import connect
from websockets.asyncio.server import serve
import server

async def read(ws):
    return json.loads(await asyncio.wait_for(ws.recv(),3))

async def test():
    async with serve(server.handle,"127.0.0.1",0) as relay:
        url=f"ws://127.0.0.1:{relay.sockets[0].getsockname()[1]}/campus/live"
        async with connect(url,proxy=None) as a,connect(url,proxy=None) as b:
            await a.send(server.encode("join","old",0))
            features = await read(a)
            assert "mounts-v1" in features and "ride-voice-v1" in features and "gt-v1" in features
            await read(a)
            await b.send(server.encode("join","new",1))
            await read(b)
            assert await read(a)==await read(b)
            for args,extra in [
                ((1,0,"frog","peacock"),[{},{},{"2":"peacock"}]),
                ((1,0,"frog","gt"),[{},{},{"2":"gt"}]),
                ((1,8,"niulai","peacock"),[{"2":8},{"2":"niulai"},{"2":"peacock"}]),
                ((2,0,"niulai","broom"),[{},{"2":"niulai"}]),
                ((3,0,"frog","broom"),[])]:
                await asyncio.sleep(.18)
                await b.send(server.encode("look","new",*args))
                result=await read(a)
                assert result==await read(b)
                assert result[3:]==extra,result
            await asyncio.sleep(.18)
            await b.send(server.encode("look","new",0,0,"frog","unknown"))
            await asyncio.wait_for(b.wait_closed(),3)
            assert b.protocol.close_code==1008
            assert (await read(a))[1]==[[1,"old",0]]
    print("PASS mount handshake, defaults, outfits, validation and leave")

if __name__ == "__main__":
    asyncio.run(test())
